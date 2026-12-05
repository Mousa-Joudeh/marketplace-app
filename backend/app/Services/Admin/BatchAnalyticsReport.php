<?php

namespace App\Services\Admin;

use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\Log;
use Throwable;

class BatchAnalyticsReport
{
    private ReportingPeriod $period;

    private array $selection;

    private array $selectedKpis;

    private array $resolved = [];

    public function __construct(
        private KpiRegistry $kpis,
        private ChartRegistry $charts,
        private AnalyticsReport $analytics,
        private BookingPerformanceQuery $booking,
        private BookingCreationHeatmapQuery $bookingHeatmap,
        private DashboardMetricsQuery $dashboard,
        private MarketplacePerformanceQuery $marketplace,
        private AiPerformanceQuery $ai,
    ) {}

    public function build(array $filters, ?ReportingPeriod $period = null): array
    {
        $this->period = $period ?? new ReportingPeriod($filters);
        $this->resolved = [];
        $compare = ($filters['compare'] ?? '1') === '1';
        $explorer = $filters['explorer_chart_id'] ?? null;
        $this->selectedKpis = $filters['kpi_ids'] ?? [];
        $this->selection = array_values(array_unique([
            ...($filters['chart_ids'] ?? []),
            ...($explorer === null ? [] : [$explorer]),
        ]));

        $requestedChartIds = $this->selection;
        $includeTrends = ($filters['include_kpi_trends'] ?? '0') === '1';

        $requestedKpis = array_intersect_key(
            array_column($this->kpis->all(), null, 'id'),
            array_flip($this->selectedKpis),
        );
        $trendIds = $includeTrends
            ? array_values(array_unique(array_filter(array_column($requestedKpis, 'trend_chart_id'))))
            : [];
        $this->selection = array_values(array_unique([...$requestedChartIds, ...$trendIds]));
        $requestedCharts = array_intersect_key(
            array_column($this->charts->all(), null, 'id'),
            array_flip($this->selection),
        );

        $chartReadings = array_map(fn (array $chart): array => $this->chart($chart, $compare), $requestedCharts);

        return [
            'as_of' => $this->period->asOf->utc()->format(BookingCreationWindow::FILTER_FORMAT),
            'period' => [
                'date_from' => $this->period->start->toDateString(),
                'date_to' => $this->period->end->toDateString(),
                'timezone' => BookingCreationWindow::TIMEZONE,
                'is_partial' => $this->period->isPartial,
                'previous' => $compare ? [
                    'date_from' => $this->period->start->subDays($this->dayCount())->toDateString(),
                    'date_to' => $this->period->start->subDay()->toDateString(),
                    'is_partial' => $this->period->isPartial,
                ] : null,
            ],
            'kpis' => (object) array_map(fn (array $kpi): array => $this->kpi($kpi, $compare), $requestedKpis),
            'charts' => (object) array_intersect_key($chartReadings, array_flip($requestedChartIds)),
            ...($includeTrends ? [
                'kpi_trends' => (object) array_intersect_key($chartReadings, array_flip(array_diff($trendIds, $requestedChartIds))),
            ] : []),
            ...($explorer === null ? [] : ['explorer_chart_id' => $explorer]),
        ];
    }

    private function kpi(array $definition, bool $compare): array
    {
        $current = $this->item($definition['id'], fn () => $this->reading($definition, false));
        $comparison = null;
        if ($compare && $definition['scope'] === 'period') {
            $previous = $this->item($definition['id'], fn () => $this->reading($definition, true));
            $change = $current['value'] === null || $previous['value'] === null
                ? null : $current['value'] - $previous['value'];
            $comparison = [
                ...$previous,
                'absolute_change' => $this->displayNumber($change),
                'percent_change' => $change === null || $previous['value'] == 0 ? null : round(100 * $change / $previous['value'], 2),
            ];
        }

        $current['value'] = $this->displayNumber($current['value']);
        if ($comparison !== null) {
            $comparison['value'] = $this->displayNumber($comparison['value']);
        }

        return [...$current, 'scope' => $definition['scope'], 'comparison' => $comparison];
    }

    private function item(string $id, Closure $read): array
    {
        try {
            $reading = $read();

            return $reading === null
                ? ['state' => 'unavailable', 'value' => null, 'drill_down' => null]
                : ['state' => $reading['value'] === null ? 'not_applicable' : 'available', ...$reading];
        } catch (Throwable $failure) {
            $this->logFailure($id, $failure);

            return ['state' => 'error', 'value' => null, 'drill_down' => null];
        }
    }

    private function chart(array $definition, bool $compare): array
    {
        $series = [];
        $metricIds = $definition['metric_ids'] ?? [$definition['metric_id']];
        $scope = $definition['scope'] ?? $this->kpis->definition($metricIds[0])['scope'];
        foreach ($metricIds as $id) {
            $metric = $this->kpis->definition($id);
            $current = $this->seriesPoints($definition['id'], $metric, false);
            $previous = $compare && $scope === 'period' ? $this->seriesPoints($definition['id'], $metric, true) : null;

            $series[] = [
                'metric_id' => $id,
                'label' => $metric['label'],
                ...$current,
                'previous' => $previous,
            ];
        }

        $states = array_column($series, 'state');
        $state = in_array('error', $states, true) ? 'error' : (in_array('unavailable', $states, true) ? 'unavailable' : 'available');

        return [
            'state' => $state,
            'scope' => $scope,
            'compatible_chart_types' => $definition['compatible_chart_types'],
            'series' => $series,
        ];
    }

    private function seriesPoints(string $chart, array $metric, bool $previous): array
    {
        try {
            $points = $this->points($chart, $metric, $previous);

            return ['state' => $points === null ? 'unavailable' : 'available', 'points' => $points];
        } catch (Throwable $failure) {
            $this->logFailure($chart, $failure);

            return ['state' => 'error', 'points' => null];
        }
    }

    private function reading(array $definition, bool $previous): ?array
    {
        $id = $definition['id'];
        $window = $this->window($previous);
        if ($id === KpiRegistry::NEW_BOOKINGS) {
            $value = ($this->selected('new_bookings_trend') || $this->selected('booking_creation_heatmap'))
                ? array_sum($this->bookingDaily($previous))
                : $this->read('bookings.count', $previous, fn () => $this->analytics->bookingCount($window));

            return $this->readingValue($definition, $value, $window->filters());
        }
        if (in_array($id, BookingPerformanceQuery::PENDING_METRICS, true)) {
            $result = $this->bookingSnapshot()[$id];

            return $this->readingValue($definition, $result['value'], $result['filters']);
        }
        if (in_array($id, DashboardMetricsQuery::KPI_IDS, true)) {
            $value = $id === 'bookings_total' && $this->selected('booking_status_distribution')
                ? array_sum(array_column($this->bookingSnapshot()['status_distribution'], 'value'))
                : $this->read($id, false, fn () => $this->dashboard->count($id));

            return $this->readingValue($definition, $value, $definition['drill_down']['query'] ?? []);
        }
        if ($definition['category'] === 'marketplace') {
            if ($definition['scope'] === 'snapshot') {
                $snapshot = $this->read($id, false, fn () => $this->marketplace->snapshotMetric($id));

                return $this->readingValue($definition, $snapshot['value'], $snapshot['filters']);
            }

            $growthChart = match ($id) {
                'new_customer_accounts' => 'customer_growth_trend',
                'new_provider_profiles' => 'provider_growth_trend',
                default => null,
            };
            $value = $growthChart !== null && $this->selected($growthChart)
                ? array_sum($this->marketplaceDaily($id, $previous))
                : $this->read($id, $previous, fn () => $this->marketplace->periodCount($id, $window));

            return $this->readingValue($definition, $value, $this->marketplace->filters($id, $window));
        }

        if ($definition['category'] !== 'ai') {
            return null;
        }

        $value = match ($id) {
            KpiRegistry::AI_SESSIONS => $this->aiSessions($previous),
            'new_ai_subscriptions' => $this->read($id, $previous, fn () => $this->ai->subscriptionCount($window)),
            'unique_ai_users' => $this->uniqueAiUsers($previous),
            'average_ai_sessions_per_user' => $this->ai->sessionsPerUser($this->aiSessions($previous), $this->uniqueAiUsers($previous)),
            'new_ai_users' => $this->aiUsers($previous)['new'],
            'returning_ai_users' => $this->aiUsers($previous)['returning'],
        };

        return $this->readingValue($definition, $value);
    }

    private function points(string $chart, array $metric, bool $previous): ?array
    {
        $id = $metric['id'];

        return match ($chart) {
            'booking_creation_heatmap' => $this->heatmap($previous)['points'],
            'new_bookings_trend' => $this->dailyPoints($metric, $this->bookingDaily($previous), $previous, true),
            'customer_growth_trend', 'provider_growth_trend' => $this->dailyPoints(
                $metric, $this->marketplaceDaily($id, $previous), $previous, true, true,
            ),
            'ai_sessions_trend' => $this->dailyPoints($metric, $this->aiDaily($previous), $previous),
            'ai_user_adoption_trend' => $this->dailyPoints($metric, $this->aiFirstRecordedDaily($previous), $previous),
            'ai_sessions_by_tool' => array_map(
                fn (array $row): array => $this->point($row['tool_key'], $row['count']),
                $this->aiTools($previous),
            ),
            'booking_status_distribution' => array_map(fn (array $row): array => $this->point(
                $row['status'],
                $row['value'],
                $row['filters'] === null ? null : ['path' => $metric['drill_down']['path'], 'filters' => $row['filters']],
            ), $this->bookingSnapshot()['status_distribution']),
            'marketplace_supply_distribution', 'marketplace_participation' => $this->metricPoint($metric, $previous),
            default => null,
        };
    }

    private function metricPoint(array $metric, bool $previous): ?array
    {
        $reading = $this->reading($metric, $previous);

        return $reading === null ? null : [$this->point($metric['id'], $reading['value'], $reading['drill_down'])];
    }

    private function dailyPoints(
        array $metric,
        array $counts,
        bool $previous,
        bool $drillDown = false,
        bool $marketplace = false,
    ): array {
        $until = $this->window($previous)->until;

        return array_map(function (CarbonImmutable $day) use ($metric, $counts, $drillDown, $marketplace, $until): array {
            $date = $day->toDateString();
            $value = (int) ($counts[$date] ?? 0);
            if (! $drillDown) {
                return $this->point($date, $value);
            }

            $dayEnd = ReportingPeriod::localBoundary($day->addDay());
            $window = new BookingCreationWindow(ReportingPeriod::localBoundary($day), $dayEnd->min($until));
            $filters = $marketplace ? $this->marketplace->filters($metric['id'], $window) : $window->filters();

            return $this->point($date, $value, ['path' => $metric['drill_down']['path'], 'filters' => $filters]);
        }, $this->days($previous));
    }

    private function bookingSnapshot(): array
    {
        return $this->read('bookings.snapshot', false, fn () => $this->booking->snapshot(
            $this->period->asOf,
            $this->selected('booking_status_distribution'),
            array_intersect(BookingPerformanceQuery::PENDING_METRICS, $this->selectedKpis),
        ));
    }

    private function bookingDaily(bool $previous): array
    {
        if ($this->selected('booking_creation_heatmap')) {
            return $this->heatmap($previous)['daily'];
        }

        return $this->read('bookings.daily', $previous, fn () => $this->analytics->bookingCounts($this->window($previous), $this->days($previous)));
    }

    private function heatmap(bool $previous): array
    {
        return $this->read('bookings.heatmap', $previous, fn () => $this->bookingHeatmap->aggregate($this->window($previous)));
    }

    private function marketplaceDaily(string $metric, bool $previous): array
    {
        return $this->read($metric.'.daily', $previous, fn () => $this->marketplace->growthCounts(
            $metric, $this->window($previous), $this->days($previous),
        ));
    }

    private function aiSessions(bool $previous): int
    {
        if ($this->selected('ai_sessions_trend')) {
            return array_sum($this->aiDaily($previous));
        }
        if ($this->selected('ai_sessions_by_tool')) {
            return array_sum(array_column($this->aiTools($previous), 'count'));
        }

        return $this->read('ai.sessions', $previous, fn () => $this->ai->sessionCount($this->window($previous)));
    }

    private function aiTools(bool $previous): array
    {
        return $this->read('ai.tools', $previous, fn () => $this->ai->countsByTool($this->window($previous)));
    }

    private function aiDaily(bool $previous): array
    {
        return $this->read('ai.daily', $previous, fn () => $this->ai->sessionCountsByDay($this->window($previous), $this->days($previous)));
    }

    private function aiFirstRecordedDaily(bool $previous): array
    {
        return $this->read('ai.first_recorded_daily', $previous, fn () => $this->ai->firstRecordedCountsByDay($this->window($previous), $this->days($previous)));
    }

    private function uniqueAiUsers(bool $previous): int
    {
        if ($this->selected('ai_user_adoption_trend')
            || array_intersect(['new_ai_users', 'returning_ai_users'], $this->selectedKpis) !== []) {
            return $this->aiUsers($previous)['unique'];
        }

        return $this->read('ai.unique_users', $previous, fn () => $this->ai->distinctUsers($this->window($previous)));
    }

    private function aiUsers(bool $previous): array
    {
        if ($this->selected('ai_user_adoption_trend')) {
            return $this->ai->userCountsFromDaily($this->aiFirstRecordedDaily($previous));
        }

        return $this->read('ai.users', $previous, fn () => $this->ai->userCounts($this->window($previous)));
    }

    private function window(bool $previous): BookingCreationWindow
    {
        return $previous ? $this->period->previousWindow() : $this->period->currentWindow();
    }

    private function days(bool $previous): array
    {
        $days = $this->period->days();

        return $previous ? array_map(fn (CarbonImmutable $day) => $day->subDays(count($days)), $days) : $days;
    }

    private function dayCount(): int
    {
        return (int) $this->period->start->diffInDays($this->period->end) + 1;
    }

    private function selected(string $chart): bool
    {
        return in_array($chart, $this->selection, true);
    }

    private function read(string $key, bool $previous, Closure $calculate): mixed
    {
        $key .= $previous ? '.previous' : '.current';
        if (! array_key_exists($key, $this->resolved)) {
            try {
                $this->resolved[$key] = $calculate();
            } catch (Throwable $failure) {
                $this->resolved[$key] = $failure;
            }
        }
        $result = $this->resolved[$key];
        if ($result instanceof Throwable) {
            throw $result;
        }

        return $result;
    }

    private function readingValue(array $definition, int|float|null $value, array $filters = []): array
    {
        return [
            'value' => $value,
            'drill_down' => $definition['drill_down'] === null ? null : [
                'path' => $definition['drill_down']['path'], 'filters' => (object) $filters,
            ],
        ];
    }

    private function point(?string $key, int|float|null $value, ?array $drillDown = null): array
    {
        return ['key' => $key, 'value' => $value, 'drill_down' => $drillDown];
    }

    private function displayNumber(int|float|null $value): int|float|null
    {
        return is_float($value) ? round($value, 2) : $value;
    }

    private function logFailure(string $id, Throwable $failure): void
    {
        Log::warning('Batch analytics calculation failed.', ['item' => $id, 'exception_type' => $failure::class]);
    }
}
