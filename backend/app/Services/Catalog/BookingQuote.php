<?php

namespace App\Services\Catalog;

use App\Models\Equipment;
use App\Models\Package;
use App\Models\Service;
use App\Models\Space;
use App\Services\Provider\ProviderScheduling;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class BookingQuote
{
    private const ZONE = 'Asia/Amman';

    private const MAX_FILS = 999999999999;

    private const LIMITATIONS = [
        'confirmed_reservations_only',
        'optional_add_ons_unavailable',
        'configured_space_buffers_unavailable',
        'participant_limits_require_configured_capacity',
        'independently_timed_stages_unavailable',
        'pooled_staff_or_remote_capacity_unavailable',
        'cross_day_scheduling_unavailable',
    ];

    public function __construct(
        private PublicCatalog $catalog,
        private CatalogReadiness $readiness,
        private ProviderScheduling $scheduling,
    ) {}

    public function availability(string $type, string $slug, array $selection): array
    {
        return DB::transaction(function () use ($type, $slug, $selection): array {
            [$listing, $rate, $limit] = $this->selection($type, $slug, $selection);
            $this->subtotal($rate, $selection['duration_minutes'] ?? null);

            return $this->summary($listing, $selection, $rate, $limit) + [
                'from' => $selection['from'],
                'until' => $selection['until'],
                'slots' => $this->slots($listing, $selection),
            ];
        });
    }

    public function quote(string $type, string $slug, array $selection): array
    {
        $start = CarbonImmutable::parse($selection['starts_at'])->setTimezone(self::ZONE);
        $end = CarbonImmutable::parse($selection['ends_at'])->setTimezone(self::ZONE);
        if ($end->gt($start->startOfDay()->addDay())) {
            throw ValidationException::withMessages(['ends_at' => 'Select a slot within one Asia/Amman calendar day.']);
        }

        $selection['from'] = $selection['until'] = $start->toDateString();
        if ($selection['unit'] === 'hourly') {
            $seconds = (int) $start->diffInSeconds($end);
            if ($seconds <= 0 || $seconds % 1800 !== 0) {
                throw ValidationException::withMessages(['ends_at' => 'Hourly quotes use 30-minute increments.']);
            }
            $selection['duration_minutes'] = intdiv($seconds, 60);
        }

        return DB::transaction(function () use ($type, $slug, $selection, $start, $end): array {
            [$listing, $rate, $limit] = $this->selection($type, $slug, $selection);
            $slot = collect($this->slots($listing, $selection))->first(
                fn (array $candidate): bool => $candidate['starts_at'] === $start->utc()->toIso8601String()
                    && $candidate['ends_at'] === $end->utc()->toIso8601String(),
            );
            abort_unless($slot !== null, 409, 'The requested slot is unavailable.');

            $minutes = $selection['duration_minutes'] ?? null;
            $total = $this->subtotal($rate, $minutes);

            return $this->summary($listing, $selection, $rate, $limit) + [
                'binding' => false,
                'capacity_reserved' => false,
                'slot' => $slot,
                'pricing' => [
                    'currency' => 'JOD',
                    'unit' => $selection['unit'],
                    'unit_price' => self::money($rate),
                    'billable_minutes' => $minutes,
                    'subtotal' => self::money($total),
                    'total' => self::money($total),
                ],
            ];
        });
    }

    private function selection(string $type, string $slug, array $selection): array
    {
        $listing = $this->catalog->eligible($type)->with('providerProfile')->where('slug', $slug)->firstOrFail();
        abort_unless($listing->slug === $slug, 404);
        $unit = $selection['unit'];
        $rate = match (true) {
            $listing instanceof Space => match ($unit) {
                'daily' => $listing->daily_rate,
                'hourly' => $listing->hourly_rate,
                default => null,
            },
            $listing instanceof Service => ! $listing->is_addon_only && $listing->pricing_unit === $unit ? $listing->price : null,
            $listing instanceof Package => $unit === 'fixed' ? $listing->price : null,
        };
        if ($rate === null || ! preg_match('/\A[0-9]{1,9}\.[0-9]{3}\z/', $rate) || ($fils = (int) str_replace('.', '', $rate)) === 0) {
            throw ValidationException::withMessages(['unit' => 'This listing does not support a positive rate for the selected unit.']);
        }
        if ($unit === 'fixed') {
            $duration = $listing instanceof Service ? $listing->estimated_duration_minutes : $listing->session_duration_minutes;
            abort_unless($duration > 0 && $duration <= 1440, 409, 'This listing has no supported fixed session duration.');
        }

        $seen = [];
        $remaining = 250;
        $limit = $this->validateComposition($listing, (int) $listing->provider_profile_id, $seen, $remaining);
        if ($limit !== null && $selection['participant_count'] > $limit) {
            throw ValidationException::withMessages(['participant_count' => 'The group exceeds the listing or an included space capacity.']);
        }

        return [$listing, $fils, $limit];
    }

    private function validateComposition(Model $resource, int $providerId, array &$seen, int &$remaining): ?int
    {
        abort_if(--$remaining < 0, 409, 'The included composition exceeds the supported size.');
        abort_unless((int) $resource->provider_profile_id === $providerId
            && in_array($resource->status, ['draft', 'published'], true)
            && $this->readiness->validListing($resource), 409, 'A required resource is unavailable.');
        $key = $resource->getTable().':'.$resource->id;
        abort_if(isset($seen[$key]), 409, 'The composition requires the same exclusive resource more than once.');
        $seen[$key] = true;

        $limit = match (true) {
            $resource instanceof Space => (int) $resource->capacity,
            $resource instanceof Package => $resource->max_participants,
            default => null,
        };
        abort_if($resource instanceof Space && $resource->booking_buffer_minutes > 0, 409,
            'Availability for a space with a configured booking buffer is unsupported.');

        $links = match (true) {
            $resource instanceof Package => $resource->items()->with(['space', 'service', 'equipment']),
            $resource instanceof Space => $resource->spaceEquipment()->with('equipment'),
            default => $resource->serviceEquipment()->with('equipment'),
        };
        $included = $links->where('is_optional', false)->orderBy('id')->limit(51)->get();
        abort_if($included->count() > 50 || ($resource instanceof Package && $included->isEmpty()), 409,
            'The included composition is invalid or exceeds the supported size.');

        $capacities = [$limit];
        if ($resource instanceof Service && $resource->space_id !== null) {
            abort_unless($resource->space instanceof Space, 409, 'An included space is unavailable.');
            $capacities[] = $this->validateComposition($resource->space, $providerId, $seen, $remaining);
        }

        foreach ($included as $link) {
            abort_unless($link->quantity > 0, 409, 'An included component has invalid quantity.');
            if ($resource instanceof Package) {
                abort_unless(count(array_filter([$link->space_id, $link->service_id, $link->equipment_id])) === 1
                    && ($link->duration_minutes === null || ($link->duration_minutes > 0 && $link->duration_minutes <= 1440)),
                    409, 'An included component is invalid.');
            }
            if ($link->equipment_id !== null) {
                abort_if(--$remaining < 0, 409, 'The included composition exceeds the supported size.');
                abort_unless($link->equipment instanceof Equipment
                    && (int) $link->equipment->provider_profile_id === $providerId
                    && in_array($link->equipment->status, ['draft', 'published'], true)
                    && $link->quantity <= CatalogReadiness::usableStock($link->equipment),
                    409, 'Required equipment is unavailable.');
                continue;
            }
            $child = $link->space ?? $link->service;
            abort_unless(($child instanceof Space || $child instanceof Service) && $link->quantity === 1,
                409, 'An included component is unavailable.');
            $capacities[] = $this->validateComposition($child, $providerId, $seen, $remaining);
        }

        $capacities = array_filter($capacities, fn (?int $value): bool => $value !== null);

        return $capacities === [] ? null : min($capacities);
    }

    private function slots(Model $listing, array $selection): array
    {
        $result = $this->scheduling->slots($listing->providerProfile, $selection + [
            'resource_type' => $listing->getTable(),
            'resource_id' => $listing->id,
        ]);

        return array_map(function (array $slot): array {
            $start = CarbonImmutable::parse($slot['starts_at']);
            $intervals = $slot['intervals'] ?? [$slot];

            return [
                'local_date' => $start->setTimezone(self::ZONE)->toDateString(),
                'starts_at' => $start->utc()->toIso8601String(),
                'ends_at' => CarbonImmutable::parse($slot['ends_at'])->utc()->toIso8601String(),
                'intervals' => array_map(static fn (array $interval): array => [
                    'starts_at' => CarbonImmutable::parse($interval['starts_at'])->utc()->toIso8601String(),
                    'ends_at' => CarbonImmutable::parse($interval['ends_at'])->utc()->toIso8601String(),
                ], $intervals),
            ];
        }, $result['slots']);
    }

    private function summary(Model $listing, array $selection, int $rate, ?int $limit): array
    {
        return [
            'listing' => ['type' => $listing->getTable(), 'slug' => $listing->slug, 'title' => $listing->title],
            'timezone' => self::ZONE,
            'unit' => $selection['unit'],
            'currency' => 'JOD',
            'unit_price' => self::money($rate),
            'participant_count' => (int) $selection['participant_count'],
            'participant_limit' => $limit,
            'as_of' => CarbonImmutable::now('UTC')->toIso8601String(),
            'limitations' => self::LIMITATIONS,
        ];
    }

    private function subtotal(int $rate, ?int $minutes): int
    {
        // One hourly line, rounded to the nearest fils with half-fils rounded up.
        $total = $minutes === null ? $rate : intdiv($rate * $minutes + 30, 60);
        abort_if($total > self::MAX_FILS, 409, 'The total exceeds the supported booking amount.');

        return $total;
    }

    private static function money(int $fils): string
    {
        return sprintf('%d.%03d', intdiv($fils, 1000), $fils % 1000);
    }
}
