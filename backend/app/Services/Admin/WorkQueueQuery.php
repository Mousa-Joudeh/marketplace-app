<?php

namespace App\Services\Admin;

use App\Models\Booking;
use App\Models\ProviderProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

final class WorkQueueQuery
{
    public const MAX_PAGE = 10000;

    public const PENDING_PROVIDERS = 'pending_providers';

    public const UPCOMING = 'upcoming_pending_bookings';

    public const PAST_START = 'past_start_pending_bookings';

    public const LEGACY_TYPES = [self::PENDING_PROVIDERS, self::UPCOMING];

    public const TYPES = [...self::LEGACY_TYPES, self::PAST_START];

    private const METADATA = [
        self::PENDING_PROVIDERS => [
            'priority' => 'normal',
            'reason_code' => 'provider_approval_pending',
            'recommended_action' => 'review_provider',
        ],
        self::UPCOMING => [
            'priority' => 'medium',
            'reason_code' => 'booking_starts_within_24h_while_pending',
            'recommended_action' => 'review_booking',
        ],
        self::PAST_START => [
            'priority' => 'high',
            'reason_code' => 'booking_start_passed_while_pending',
            'recommended_action' => 'review_booking',
        ],
    ];

    public function __construct(private BookingPerformanceQuery $bookings) {}

    public function legacy(string $type, CarbonImmutable $now): array
    {
        $counts = [
            self::PENDING_PROVIDERS => $this->population(self::PENDING_PROVIDERS, $now)->count(),
            self::UPCOMING => $this->population(self::UPCOMING, $now)->count(),
        ];
        $items = $this->ordered($this->population($type, $now), $type, 'asc')
            ->paginate(15, $this->columns($type), total: $counts[$type])
            ->appends(['type' => $type]);

        return ['type' => $type, 'counts' => $counts, 'items' => $items];
    }

    public function smart(array $filters, CarbonImmutable $asOf): array
    {
        $type = $filters['type'] ?? self::PENDING_PROVIDERS;
        $timestamp = $asOf->format(BookingCreationWindow::FILTER_FORMAT);
        $snapshot = $this->bookings->snapshot($asOf, includeDistribution: false, metricIds: [self::UPCOMING, self::PAST_START]);
        $byType = [
            self::PENDING_PROVIDERS => $this->population(self::PENDING_PROVIDERS, $asOf)->count(),
            self::UPCOMING => $snapshot[self::UPCOMING]['value'],
            self::PAST_START => $snapshot[self::PAST_START]['value'],
        ];
        $byPriority = ['high' => 0, 'medium' => 0, 'normal' => 0];
        foreach ($byType as $queueType => $count) {
            $byPriority[self::METADATA[$queueType]['priority']] += $count;
        }

        $search = $filters['search'] ?? null;
        $query = $this->population($type, $asOf);
        if ($search !== null) {
            $this->applySearch($query, $type, $search);
        }

        $direction = ($filters['sort'] ?? 'default') === 'newest' ? 'desc' : 'asc';
        $perPage = (int) ($filters['per_page'] ?? 15);
        $total = $search === null ? $byType[$type] : $query->toBase()->getCountForPagination();
        $items = $this->ordered($query, $type, $direction)
            ->paginate(
                $perPage,
                $this->columns($type),
                page: (int) ($filters['page'] ?? 1),
                total: min($total, self::MAX_PAGE * $perPage),
            )
            ->appends(array_replace($filters, ['type' => $type, 'as_of' => $timestamp]))
            ->through(fn (Model $record): array => [
                ...$record->toArray(),
                ...self::METADATA[$type],
                'record_url' => ($type === self::PENDING_PROVIDERS ? '/providers/' : '/bookings/').$record->getKey(),
            ]);

        return [
            'type' => $type,
            'as_of' => $timestamp,
            'counts' => ['by_type' => $byType, 'by_priority' => $byPriority],
            'items' => array_replace($items->toArray(), ['total' => $total]),
        ];
    }

    private function population(string $type, CarbonImmutable $asOf): Builder
    {
        return match ($type) {
            self::PENDING_PROVIDERS => ProviderProfile::query()->pendingApproval(),
            self::UPCOMING => $this->bookings->pendingInScope(Booking::query(), BookingPerformanceQuery::UPCOMING, $asOf),
            self::PAST_START => $this->bookings->pendingInScope(Booking::query(), BookingPerformanceQuery::PAST_START, $asOf),
        };
    }

    private function ordered(Builder $query, string $type, string $direction): Builder
    {
        if ($type === self::PENDING_PROVIDERS) {
            $query->orderByRaw('created_at IS NULL');
        }

        return $query->orderBy($type === self::PENDING_PROVIDERS ? 'created_at' : 'starts_at', $direction)
            ->orderBy('id', $direction);
    }

    private function applySearch(Builder $query, string $type, string $search): void
    {
        $pattern = '%'.strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        if ($type === self::PENDING_PROVIDERS) {
            $query->where(fn (Builder $providers) => $providers
                ->whereRaw("display_name LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("city LIKE ? ESCAPE '!'", [$pattern]));

            return;
        }

        $query->whereRaw("reference LIKE ? ESCAPE '!'", [$pattern]);
    }

    private function columns(string $type): array
    {
        return $type === self::PENDING_PROVIDERS
            ? ['id', 'display_name', 'city', 'approval_status', 'created_at']
            : ['id', 'reference', 'status', 'starts_at', 'provider_profile_id'];
    }
}
