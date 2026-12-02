<?php

namespace App\Services\Admin;

use App\Models\Booking;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class AnalyticsReport
{
    public function __construct(
        private KpiRegistry $kpis,
        private BookingPerformanceQuery $performance,
    ) {}

    public function build(array $filters, bool $compareNewBookings = false, bool $includeBookingPerformance = false): array
    {
        $timezone = BookingCreationWindow::TIMEZONE;
        $period = new ReportingPeriod($filters, $compareNewBookings);
        $asOf = $period->asOf;
        $days = $period->days();
        $currentWindow = $period->currentWindow();
        $visits = $this->dailyCounts(
            DB::table('page_visits')
                ->where('visited_at', '>=', $currentWindow->from->utc())
                ->where('visited_at', '<', ReportingPeriod::localBoundary($period->end->addDay())->utc()),
            'visited_at',
            $days,
        );
        $bookings = $this->bookingCounts($currentWindow, $days);
        $daily = [];

        foreach ($days as $day) {
            $date = $day->toDateString();
            $row = [
                'date' => $date,
                'page_visits' => (int) ($visits[$date] ?? 0),
                'new_bookings' => (int) ($bookings[$date] ?? 0),
            ];
            if ($compareNewBookings) {
                $row['new_bookings_filters'] = $period->dayWindow($day)->filters();
            }

            $daily[] = $row;
        }

        $report = [
            'date_from' => $period->start->toDateString(),
            'date_to' => $period->end->toDateString(),
            'timezone' => $timezone,
            'totals' => [
                'page_visits' => array_sum(array_column($daily, 'page_visits')),
                'new_bookings' => array_sum(array_column($daily, 'new_bookings')),
            ],
            'daily' => $daily,
        ];

        if ($compareNewBookings) {
            $previousWindow = $period->previousWindow();
            $current = $report['totals']['new_bookings'];
            $previous = $this->bookingCount($previousWindow);
            $change = $current - $previous;

            $metric = $this->kpis->definition(KpiRegistry::NEW_BOOKINGS);
            $report['new_bookings_comparison'] = [
                'metric_id' => $metric['id'],
                'unit' => $metric['unit'],
                'date_basis' => $metric['date_basis'],
                'timezone' => $timezone,
                'as_of' => $asOf->utc()->format(BookingCreationWindow::FILTER_FORMAT),
                'availability' => 'available',
                'current' => ['value' => $current, 'is_partial' => $period->isPartial, 'filters' => $currentWindow->filters()],
                'previous' => ['value' => $previous, 'is_partial' => $period->isPartial, 'filters' => $previousWindow->filters()],
                'absolute_change' => $change,
                'percent_change' => $previous === 0 ? null : round(100 * $change / $previous, 2),
                'comparison_state' => $previous === 0 ? 'zero_baseline' : 'comparable',
            ];
        }

        if ($includeBookingPerformance) {
            $report[BookingPerformanceQuery::INCLUDE] = $this->performance->snapshot($asOf);
        }

        return $report;
    }

    public function bookingCount(BookingCreationWindow $window): int
    {
        return $window->apply(Booking::query())->count();
    }

    /** @param list<CarbonImmutable> $days */
    public function bookingCounts(BookingCreationWindow $window, array $days): array
    {
        return $this->dailyCounts($window->apply(Booking::query())->toBase(), 'bookings.created_at', $days);
    }

    /** @param list<CarbonImmutable> $days */
    private function dailyCounts(Builder $query, string $timestamp, array $days): array
    {
        $cases = [];
        $bindings = [];

        // Use UTC cutoffs for local midnights without relying on MySQL timezone tables.
        foreach ($days as $day) {
            $cases[] = "WHEN {$timestamp} < ? THEN ?";
            $bindings[] = ReportingPeriod::localBoundary($day->addDay())->utc()->toDateTimeString();
            $bindings[] = $day->toDateString();
        }

        return $query
            ->selectRaw('CASE '.implode(' ', $cases).' END AS local_date, COUNT(*) AS total', $bindings)
            ->groupBy('local_date')
            ->pluck('total', 'local_date')
            ->all();
    }
}
