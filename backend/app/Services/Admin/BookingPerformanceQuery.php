<?php

namespace App\Services\Admin;

use App\Models\Booking;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

class BookingPerformanceQuery
{
    public const INCLUDE = 'booking_performance';

    public const UPCOMING = 'upcoming';

    public const PAST_START = 'past_start';

    public const PENDING_METRICS = ['pending_bookings', 'upcoming_pending_bookings', 'past_start_pending_bookings'];

    private const PENDING_STATUS = 'pending';

    public function pendingInScope(Builder $bookings, string $scope, CarbonImmutable $asOf): Builder
    {
        [$condition, $bindings] = $this->startCondition($scope, $asOf);

        return $bookings->where('bookings.status', self::PENDING_STATUS)->whereRaw($condition, $bindings);
    }

    public function snapshot(CarbonImmutable $asOf, bool $includeDistribution = true, ?array $metricIds = null): array
    {
        $query = Booking::query()->select('status')
            ->selectRaw('status = ? AS is_pending', [self::PENDING_STATUS])
            ->groupBy('status');
        if ($includeDistribution || $metricIds === null || in_array('pending_bookings', $metricIds, true)) {
            $query->selectRaw('COUNT(*) AS total');
        }
        if (! $includeDistribution) {
            $query->where('status', self::PENDING_STATUS);
        }
        foreach (['upcoming_pending_bookings' => self::UPCOMING, 'past_start_pending_bookings' => self::PAST_START] as $metric => $scope) {
            if ($metricIds === null || in_array($metric, $metricIds, true)) {
                [$condition, $bindings] = $this->startCondition($scope, $asOf);
                $query->selectRaw("SUM(CASE WHEN {$condition} THEN 1 ELSE 0 END) AS {$scope}", $bindings);
            }
        }
        if ($metricIds === null) {
            $query->selectRaw('SUM(CASE WHEN starts_at IS NULL THEN 1 ELSE 0 END) AS without_start');
        }
        $groups = $query->orderBy('status')->toBase()->get();

        $timestamp = $asOf->utc()->format(BookingCreationWindow::FILTER_FORMAT);
        $pending = $groups->first(fn (object $group): bool => (bool) $group->is_pending);
        $distribution = [];
        $unknown = 0;
        foreach ($includeDistribution ? $groups : [] as $group) {
            $status = trim($group->status);
            if ($status === '') {
                $unknown += (int) $group->total;

                continue;
            }

            $distribution[] = [
                'status' => $group->status,
                'value' => (int) $group->total,
                'filters' => $status === $group->status ? ['status' => $status] : null,
            ];
        }
        if ($unknown > 0) {
            $distribution[] = ['status' => null, 'value' => $unknown, 'filters' => null];
        }

        return [
            'as_of' => $timestamp,
            'pending_bookings' => [
                'value' => (int) ($pending->total ?? 0),
                'filters' => ['status' => self::PENDING_STATUS],
            ],
            'upcoming_pending_bookings' => [
                'value' => (int) ($pending->upcoming ?? 0),
                'filters' => ['pending_scope' => self::UPCOMING, 'pending_as_of' => $timestamp],
            ],
            'past_start_pending_bookings' => [
                'value' => (int) ($pending->past_start ?? 0),
                'filters' => ['pending_scope' => self::PAST_START, 'pending_as_of' => $timestamp],
            ],
            'pending_without_start' => (int) ($pending->without_start ?? 0),
            'status_distribution' => $distribution,
        ];
    }

    private function startCondition(string $scope, CarbonImmutable $asOf): array
    {
        $utc = $asOf->utc();

        return match ($scope) {
            self::UPCOMING => ['bookings.starts_at between ? and ?', [$utc, $utc->addHours(24)]],
            self::PAST_START => ['bookings.starts_at < ?', [$utc]],
        };
    }
}
