<?php

namespace App\Services\Admin;

use App\Models\Booking;
use App\Models\Category;
use App\Models\MarketplaceActivityEvent;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\Cursor;
use Illuminate\Support\Collection;

final class MarketplaceActivityQuery
{
    private const SUBJECT_MODELS = [
        'users' => User::class,
        'bookings' => Booking::class,
        'providers' => ProviderProfile::class,
        'categories' => Category::class,
        'spaces' => Space::class,
        'services' => Service::class,
        'packages' => Package::class,
        'reviews' => Review::class,
    ];

    public function feed(array $filters, bool $audit, ?Cursor $cursor): array
    {
        $definitions = MarketplaceActivityEvent::TYPES + ($audit ? MarketplaceActivityEvent::CUSTOMER_AUDIT_TYPES : []);
        $query = $this->within(CarbonImmutable::parse($filters['from']), CarbonImmutable::parse($filters['before']));
        $query->whereIn('event_type', $audit ? MarketplaceActivityEvent::auditedTypes() : array_keys(MarketplaceActivityEvent::TYPES));
        if (isset($filters['category'])) {
            $types = array_filter($definitions, fn (array $type): bool => $type[0] === $filters['category']);
            $query->whereIn('event_type', array_keys($types));
        }
        foreach (['type' => 'event_type', 'subject_type' => 'subject_type'] as $key => $column) {
            if (isset($filters[$key])) {
                $query->where($column, $filters[$key]);
            }
        }
        foreach (['subject_id' => 'subject_id', 'actor_id' => 'actor_id', 'search' => 'id'] as $key => $column) {
            if (isset($filters[$key])) {
                $query->whereRaw("{$column} = CAST(? AS UNSIGNED)", [$filters[$key]]);
            }
        }
        $direction = ($filters['sort'] ?? 'newest') === 'oldest' ? 'asc' : 'desc';
        // An empty encoded value prevents Laravel from resolving a cursor from the unvalidated request body.
        $page = $query->orderBy('occurred_at', $direction)->orderBy('id', $direction)
            ->cursorPaginate((int) ($filters['per_page'] ?? 20), ['*'], 'cursor', $cursor ?? '')
            ->appends($filters);
        $events = $page->getCollection();
        $existing = $this->existingSubjects($events);

        return [
            'coverage' => MarketplaceActivityEvent::COVERAGE,
            'from' => $filters['from'],
            'before' => $filters['before'],
            'data' => $events->map(function (MarketplaceActivityEvent $event) use ($audit, $existing, $definitions): array {
                $id = (string) $event->getRawOriginal('subject_id');
                $type = $event->subject_type;

                return [
                    'id' => (string) $event->id,
                    'event_type' => $event->event_type,
                    'category' => $definitions[$event->event_type][0],
                    'occurred_at' => CarbonImmutable::parse($event->occurred_at, 'UTC')->format('Y-m-d\TH:i:s.u\Z'),
                    'subject_type' => $type,
                    'subject_id' => $id,
                    ...($audit ? ['actor_id' => (string) $event->getRawOriginal('actor_id')] : []),
                    'metadata' => (object) (isset(MarketplaceActivityEvent::CUSTOMER_AUDIT_TYPES[$event->event_type])
                        ? $this->customerMetadata($event) : $event->metadata),
                    'destination' => isset($existing[$type][$id]) ? AdminNavigation::record($type, $id) : null,
                ];
            })->all(),
            'next_page_url' => $page->nextPageUrl(),
            'prev_page_url' => $page->previousPageUrl(),
        ];
    }

    public function auditCount(BookingCreationWindow $window): int
    {
        return $this->within($window->from, $window->until)->whereIn('event_type', MarketplaceActivityEvent::auditedTypes())->count();
    }

    private function customerMetadata(MarketplaceActivityEvent $event): array
    {
        $metadata = $event->metadata ?? [];
        $allowed = match ($event->event_type) {
            'customer.booking.withdraw', 'customer.booking.request_cancellation', 'customer.booking.complete',
            'admin.booking.cancelled', 'admin.booking.cancellation_rejected' => ['before', 'after'],
            'customer.delivery.reviewed' => ['delivery_id', 'decision'],
            'admin.customer_privacy.export.decided', 'admin.customer_privacy.deletion.decided' => ['request_id', 'status'],
            default => [],
        };
        $projected = [];

        foreach ($allowed as $key) {
            $value = $metadata[$key] ?? null;
            $valid = match ($key) {
                'before', 'after' => in_array($value, ['pending', 'confirmed', 'cancelled', 'completed'], true),
                'decision' => in_array($value, ['approved', 'revision_requested'], true),
                'status' => in_array($value, ['approved', 'acknowledged', 'rejected'], true),
                'delivery_id' => (is_string($value) || is_int($value)) && preg_match('/\A[1-9][0-9]{0,19}\z/', (string) $value),
                'request_id' => is_string($value) && preg_match('/\A[0-7][0-9A-HJKMNP-TV-Z]{25}\z/i', $value),
            };
            if ($valid) {
                $projected[$key] = $key === 'delivery_id' ? (string) $value : $value;
            }
        }

        return $projected;
    }

    private function within(CarbonImmutable $from, CarbonImmutable $before): Builder
    {
        return MarketplaceActivityEvent::query()
            ->where('occurred_at', '>=', $from->utc()->format('Y-m-d H:i:s.u'))
            ->where('occurred_at', '<', $before->utc()->format('Y-m-d H:i:s.u'));
    }

    private function existingSubjects(Collection $events): array
    {
        $existing = [];
        foreach ($events->groupBy('subject_type') as $type => $group) {
            $model = self::SUBJECT_MODELS[$type] ?? null;
            if ($model === null) {
                continue;
            }
            $ids = $group->map(fn (MarketplaceActivityEvent $event): string => (string) $event->getRawOriginal('subject_id'))->unique()->all();
            $existing[$type] = array_fill_keys($model::query()->whereIn('id', $ids)->toBase()->pluck('id')->all(), true);
        }

        return $existing;
    }
}
