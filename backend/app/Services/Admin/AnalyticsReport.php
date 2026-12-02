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
        $asOf = CarbonImmutable::now($timezone)->setMicrosecond(0);
        // Use UTC for calendar arithmetic. Resolve each date in the reporting timezone separately.
        $today = CarbonImmutable::parse($asOf->toDateString(), 'UTC');
        $start = isset($filters['date_from'])
            ? CarbonImmutable::parse($filters['date_from'], 'UTC')
            : $today->subDays(29);
        $end = isset($filters['date_to'])
            ? CarbonImmutable::parse($filters['date_to'], 'UTC')
            : $today;

        $days = [];
        for ($day = $start; $day->lessThanOrEqualTo($end); $day = $day->addDay()) {
            $days[] = $day;
        }

        $isPartial = $compareNewBookings && $end->equalTo($today);
        $periodStart = $this->localBoundary($start);
        $periodEnd = $this->localBoundary($end->addDay());
        $currentWindow = new BookingCreationWindow($periodStart, $isPartial ? $asOf : $periodEnd);
        $visits = $this->dailyCounts(
            DB::table('page_visits')->where('visited_at', '>=', $periodStart->utc())->where('visited_at', '<', $periodEnd->utc()),
            'visited_at',
            $days,
        );
        $bookings = $this->dailyCounts($currentWindow->apply(Booking::query())->toBase(), 'bookings.created_at', $days);
        $daily = [];

        foreach ($days as $day) {
            $date = $day->toDateString();
            $row = [
                'date' => $date,
                'page_visits' => (int) ($visits[$date] ?? 0),
                'new_bookings' => (int) ($bookings[$date] ?? 0),
            ];
            if ($compareNewBookings) {
                $dayEnd = $isPartial && $day->equalTo($end) ? $asOf : $this->localBoundary($day->addDay());
                $row['new_bookings_filters'] = (new BookingCreationWindow($this->localBoundary($day), $dayEnd))->filters();
            }

            $daily[] = $row;
        }

        $report = [
            'date_from' => $start->toDateString(),
            'date_to' => $end->toDateString(),
            'timezone' => $timezone,
            'totals' => [
                'page_visits' => array_sum(array_column($daily, 'page_visits')),
                'new_bookings' => array_sum(array_column($daily, 'new_bookings')),
            ],
            'daily' => $daily,
        ];

        if ($compareNewBookings) {
            $previousWindow = new BookingCreationWindow(
                $this->localBoundary($start->subDays(count($days))),
                $isPartial ? $this->localBoundary($start->subDay(), $asOf->format('H:i:s')) : $periodStart,
            );
            $current = $report['totals']['new_bookings'];
            $previous = $previousWindow->apply(Booking::query())->count();
            $change = $current - $previous;

            $metric = $this->kpis->definition(KpiRegistry::NEW_BOOKINGS);
            $report['new_bookings_comparison'] = [
                'metric_id' => $metric['id'],
                'unit' => $metric['unit'],
                'date_basis' => $metric['date_basis'],
                'timezone' => $timezone,
                'as_of' => $asOf->utc()->format(BookingCreationWindow::FILTER_FORMAT),
                'availability' => 'available',
                'current' => ['value' => $current, 'is_partial' => $isPartial, 'filters' => $currentWindow->filters()],
                'previous' => ['value' => $previous, 'is_partial' => $isPartial, 'filters' => $previousWindow->filters()],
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

    private function localBoundary(CarbonImmutable $date, string $time = '00:00:00'): CarbonImmutable
    {
        $timezone = BookingCreationWindow::TIMEZONE;
        $wallTime = $date->toDateString().' '.$time;
        $boundary = CarbonImmutable::parse($wallTime, $timezone);
        $previousOffset = $boundary->utc()->subDay()->setTimezone($timezone)->offset;

        if ($previousOffset > $boundary->offset) {
            // During a fall-back overlap, the first occurrence starts the reporting window.
            $earlier = $boundary->utc()->subSeconds($previousOffset - $boundary->offset)->setTimezone($timezone);
            if ($earlier->toDateTimeString() === $wallTime) {
                return $earlier;
            }
        }

        return $boundary;
    }

    /** @param list<CarbonImmutable> $days */
    private function dailyCounts(Builder $query, string $timestamp, array $days): array
    {
        $cases = [];
        $bindings = [];

        // Use UTC cutoffs for local midnights without relying on MySQL timezone tables.
        foreach ($days as $day) {
            $cases[] = "WHEN {$timestamp} < ? THEN ?";
            $bindings[] = $this->localBoundary($day->addDay())->utc()->toDateTimeString();
            $bindings[] = $day->toDateString();
        }

        return $query
            ->selectRaw('CASE '.implode(' ', $cases).' END AS local_date, COUNT(*) AS total', $bindings)
            ->groupBy('local_date')
            ->pluck('total', 'local_date')
            ->all();
    }
}
