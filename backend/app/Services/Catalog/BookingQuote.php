<?php

namespace App\Services\Catalog;

use App\Models\Equipment;
use App\Models\Booking;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use App\Actions\Booking\TransitionBooking;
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
            [$listing, $rate, $limit, $graph, $offers] = $this->selection($type, $slug, $selection);
            $base = $this->subtotal($rate, $selection['duration_minutes'] ?? null);
            $slots = $this->slots($listing, $selection, $graph);
            if ($offers !== []) {
                $slots = array_values(array_filter($slots, fn (array $slot): bool => $this->addOnLines($offers, $slot, $base) !== null));
            }

            return $this->summary($listing, $selection, $rate, $limit) + [
                'from' => $selection['from'],
                'until' => $selection['until'],
                'slots' => $slots,
            ];
        });
    }

    public function quote(string $type, string $slug, array $selection): array
    {
        return DB::transaction(fn () => $this->prepare($type, $slug, $selection)[0]);
    }

    public function create(User $actor, string $type, string $slug, array $selection, string $key): array
    {
        $reference = 'req-'.substr(hash('sha256', $actor->id.':'.$key), 0, 28);
        ksort($selection);
        $signature = hash('sha256', json_encode([$type, $slug, $selection], JSON_THROW_ON_ERROR));
        $existing = function (User $customer) use ($reference, $signature): ?Booking {
            $booking = $customer->bookings()->where('reference', $reference)->first();
            if ($booking !== null) {
                $root = $booking->items()->whereNull('parent_booking_item_id')->firstOrFail();
                abort_unless(($root->details_snapshot['request_signature'] ?? null) === $signature, 409,
                    'This booking request key was already used for a different selection.');
            }

            return $booking;
        };
        if ($booking = $existing($actor)) {
            return [$booking, false];
        }
        $provider = $this->catalog->eligible($type)->where('slug', $slug)->firstOrFail(['provider_profile_id']);

        return DB::transaction(function () use ($actor, $type, $slug, $selection, $reference, $signature, $provider, $existing): array {
            $profile = ProviderProfile::query()->lockForUpdate()->findOrFail($provider->provider_profile_id);
            $customer = User::query()->where('role', 'customer')->where('status', 'active')->lockForUpdate()->findOrFail($actor->id);
            abort_unless($customer->hasVerifiedEmail(), 403, 'Verify your email to request a booking.');
            if ($booking = $existing($customer)) {
                return [$booking, false];
            }
            [$quote, $listing, $graph] = $this->prepare($type, $slug, $selection);
            abort_unless($listing->provider_profile_id === $profile->id, 409, 'The requested listing is no longer available.');
            $pricing = $quote['pricing'];
            $booking = $customer->bookings()->forceCreate([
                'provider_profile_id' => $profile->id, 'status' => 'pending', 'reference' => $reference,
                'starts_at' => CarbonImmutable::parse($quote['slot']['starts_at'])->utc(),
                'ends_at' => CarbonImmutable::parse($quote['slot']['ends_at'])->utc(),
                'currency' => 'JOD', 'subtotal_amount' => $pricing['total'], 'total_amount' => $pricing['total'],
                'agreed_scope' => $listing->title, 'participant_count' => $quote['participant_count'], 'created_by' => $customer->id,
            ]);
            $parents = [];
            $offers = array_column($pricing['add_ons'] ?? [], null, 'id');
            foreach ($graph as $index => [$resource, , $quantity, $parent, $offer]) {
                $line = $index === 0 ? $pricing : ($offer === null ? [] : $offers[$offer]);
                $item = $booking->items()->forceCreate([
                    match ($resource->getTable()) {
                        'spaces' => 'space_id', 'services' => 'service_id', 'equipment' => 'equipment_id', 'packages' => 'package_id',
                    } => $resource->id,
                    'parent_booking_item_id' => $parents[$parent] ?? null,
                    'item_role' => $index === 0 ? 'primary' : 'component',
                    'title_snapshot' => $resource->title, 'quantity' => $quantity,
                    'unit_price' => $line['unit_price'] ?? '0.000',
                    'pricing_unit_snapshot' => $line['unit'] ?? 'fixed',
                    'billable_minutes' => $line['billable_minutes'] ?? null,
                    'line_total_amount' => $index === 0 ? $pricing['subtotal'] : ($line['total'] ?? '0.000'),
                    'details_snapshot' => $index === 0 ? ['request_signature' => $signature] : null,
                ]);
                $parents[$index] = $item->id;
            }
            TransitionBooking::audit('customer.booking.requested', $booking, $customer->id, ['after' => 'pending']);

            return [$booking, true];
        }, 3);
    }

    private function prepare(string $type, string $slug, array $selection): array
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

        [$listing, $rate, $limit, $graph, $offers] = $this->selection($type, $slug, $selection);
        $slot = collect($this->slots($listing, $selection, $graph))->first(
            fn (array $candidate): bool => $candidate['starts_at'] === $start->utc()->toIso8601String()
                && $candidate['ends_at'] === $end->utc()->toIso8601String(),
        );
        abort_unless($slot !== null, 409, 'The requested slot is unavailable.');

        $minutes = $selection['duration_minutes'] ?? null;
        $base = $this->subtotal($rate, $minutes);
        $lines = $this->addOnLines($offers, $slot, $base);
        abort_if($lines === null, 409, 'The total exceeds the supported booking amount.');
        $total = $base + array_sum(array_column($lines, 'total_fils'));

        return [$this->summary($listing, $selection, $rate, $limit) + [
            'binding' => false,
            'capacity_reserved' => false,
            'slot' => $slot,
            'pricing' => [
                'currency' => 'JOD',
                'unit' => $selection['unit'],
                'unit_price' => self::money($rate),
                'billable_minutes' => $minutes,
                'subtotal' => self::money($base),
                'total' => self::money($total),
            ] + ($lines === [] ? [] : ['add_ons' => array_map(static function (array $line): array {
                $line['total'] = self::money($line['total_fils']);
                unset($line['total_fils']);

                return $line;
            }, $lines)]),
        ], $listing, $graph];
    }

    public static function configuration(Model $listing): array
    {
        $fixed = self::fixedDuration($listing);
        $units = array_keys(array_filter(self::rates($listing), fn ($rate): bool => $rate > 0));
        if ($fixed === null) {
            $units = array_values(array_diff($units, ['fixed']));
        }

        return $listing->only(['min_booking_minutes', 'max_booking_minutes', 'booking_buffer_minutes', 'booking_lead_time_hours']) + [
            'supported_units' => $units,
            'fixed_duration_minutes' => $fixed,
            'bookable_from' => $listing->bookable_from?->utc()->toIso8601String(),
            'bookable_until' => $listing->bookable_until?->utc()->toIso8601String(),
            'configured_participant_limit' => self::participantLimit($listing),
        ];
    }

    private static function rates(Model $listing): array
    {
        return match (true) {
            $listing instanceof Space => ['hourly' => $listing->hourly_rate, 'daily' => $listing->daily_rate],
            $listing instanceof Service => ! $listing->is_addon_only && in_array($listing->pricing_unit, ['fixed', 'hourly'], true)
                ? [$listing->pricing_unit => $listing->price] : [],
            default => ['fixed' => $listing->price],
        };
    }

    private static function fixedDuration(Model $listing): ?int
    {
        $minutes = $listing instanceof Service ? $listing->estimated_duration_minutes : $listing->session_duration_minutes;

        return $minutes > 0 && $minutes <= 1440 ? (int) (ceil($minutes / 30) * 30) : null;
    }

    private static function participantLimit(Model $listing): ?int
    {
        return match (true) {
            $listing instanceof Space => (int) $listing->capacity,
            $listing instanceof Package => $listing->max_participants,
            default => null,
        };
    }

    private function selection(string $type, string $slug, array $selection): array
    {
        $listing = $this->catalog->eligible($type)->with('providerProfile')->where('slug', $slug)->firstOrFail();
        abort_unless($listing->slug === $slug, 404);
        $unit = $selection['unit'];
        $rate = self::rates($listing)[$unit] ?? null;
        if ($rate === null || ! preg_match('/\A[0-9]{1,9}\.[0-9]{3}\z/', $rate) || ($fils = (int) str_replace('.', '', $rate)) === 0) {
            throw ValidationException::withMessages(['unit' => 'This listing does not support a positive rate for the selected unit.']);
        }
        abort_if($unit === 'fixed' && self::fixedDuration($listing) === null, 409, 'This listing has no supported fixed session duration.');

        $seen = [];
        $graph = [];
        $offers = [];
        $selected = [];
        foreach ($selection['add_ons'] ?? [] as $offer) {
            [$offerType, $id] = explode(':', $offer['id'], 2);
            abort_unless($offerType === $type, 409, 'A selected add-on is unavailable.');
            $selected[$id] = $offer['quantity'];
        }
        $limit = $this->validateComposition($listing, null, $graph, $seen, $selected, $offers);
        if ($limit !== null && $selection['participant_count'] > $limit) {
            throw ValidationException::withMessages(['participant_count' => 'The group exceeds the listing or an included space capacity.']);
        }

        return [$listing, $fils, $limit, $graph, $offers];
    }

    private function validateComposition(Model $resource, ?int $duration, array &$graph, array &$seen, array $selected, array &$offers, ?int $parent = null, ?string $offer = null): ?int
    {
        abort_unless($this->readiness->validListing($resource), 409, 'A required resource is unavailable.');
        $key = $resource->getTable().':'.$resource->id;
        abort_if(isset($seen[$key]), 409, 'The composition requires the same exclusive resource more than once.');
        $seen[$key] = true;
        $index = count($graph);
        $graph[] = [$resource, $duration, 1, $parent, $offer];
        abort_if(count($graph) > 250, 409, 'The included composition exceeds the supported size.');

        $limit = self::participantLimit($resource);
        abort_if($resource instanceof Space && $resource->booking_buffer_minutes > 0, 409,
            'Availability for a space with a configured booking buffer is unsupported.');

        $requiredCount = $this->catalog->composition($resource)->where('is_optional', false)->limit(51)->get(['id'])->count();
        $visible = $this->catalog->publicComponents($resource);
        $included = (clone $visible)->where('is_optional', false)->orderBy('id')->limit(51)->get();
        abort_if($requiredCount !== $included->count() || $requiredCount > 50 || ($resource instanceof Package && $requiredCount === 0), 409,
            'The included composition is invalid or exceeds the supported size.');

        $capacities = [$limit];
        if ($resource instanceof Service && $resource->space_id !== null) {
            $space = $this->catalog->publicLinkedSpace($resource);
            abort_unless($space instanceof Space, 409, 'An included space is unavailable.');
            $capacities[] = $this->validateComposition($space, $duration, $graph, $seen, [], $offers, $index);
        }

        if ($selected !== []) {
            $optional = $visible->where('is_optional', true)->whereIn('id', array_map('strval', array_keys($selected)))->orderBy('id')->get();
            abort_unless($optional->count() === count($selected), 409, 'A selected add-on is unavailable.');
            $included = $included->concat($optional);
        }
        foreach ($included as $link) {
            $componentDuration = $link->duration_minutes ?? $duration;
            $quantity = $link->is_optional ? (int) ($selected[$link->id] ?? 0) : $link->quantity;
            $offerId = null;
            if ($link->is_optional) {
                $price = PublicCatalog::addOnPrice($link);
                abort_if($price === null || $quantity < 1 || $quantity > $link->quantity, 409, 'The selected add-on price or quantity is unavailable.');
                $offerId = $resource->getTable().':'.$link->id;
                $offers[] = ['id' => $offerId, 'quantity' => $quantity, 'duration' => $componentDuration] + $price;
            }
            if ($link->equipment_id !== null) {
                abort_unless($link->equipment instanceof Equipment
                    && $quantity <= CatalogReadiness::usableStock($link->equipment), 409, 'Equipment is unavailable in the requested quantity.');
                $graph[] = [$link->equipment, $componentDuration, $quantity, $index, $offerId];
                abort_if(count($graph) > 250, 409, 'The included composition exceeds the supported size.');

                continue;
            }
            $child = $link->space ?? $link->service;
            abort_unless($child instanceof Space || $child instanceof Service, 409, 'An included component is unavailable.');
            $capacities[] = $this->validateComposition($child, $componentDuration, $graph, $seen, [], $offers, $index, $offerId);
        }

        $capacities = array_filter($capacities, fn (?int $value): bool => $value !== null);

        return $capacities === [] ? null : min($capacities);
    }

    private function slots(Model $listing, array $selection, array $graph): array
    {
        $result = $this->scheduling->customerSlots($listing->providerProfile, $selection, $listing, $graph);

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

    private function addOnLines(array $offers, array $slot, int $base): ?array
    {
        $lines = [];
        $remaining = self::MAX_FILS - $base;
        $slotMinutes = null;
        foreach ($offers as $offer) {
            $minutes = null;
            if ($offer['unit'] === 'per_hour') {
                $minutes = $offer['duration'] ?? ($slotMinutes ??= array_sum(array_map(
                    static fn (array $interval): int => intdiv(strtotime($interval['ends_at']) - strtotime($interval['starts_at']), 60),
                    $slot['intervals'],
                )));
                if ($minutes <= 0) {
                    return null;
                }
            }
            $rate = (int) str_replace('.', '', $offer['unit_price']);
            $scaledRate = $rate * ($minutes ?? 60);
            if ($scaledRate > 0 && $offer['quantity'] > intdiv($remaining * 60 + 29, $scaledRate)) {
                return null;
            }
            $total = intdiv($scaledRate * $offer['quantity'] + 30, 60);
            $remaining -= $total;
            unset($offer['duration']);
            $lines[] = $offer + ['billable_minutes' => $minutes, 'total_fils' => $total];
        }

        return $lines;
    }

    private static function money(int $fils): string
    {
        return sprintf('%d.%03d', intdiv($fils, 1000), $fils % 1000);
    }
}
