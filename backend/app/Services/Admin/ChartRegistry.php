<?php

namespace App\Services\Admin;

class ChartRegistry
{
    public function all(): array
    {
        return [
            [
                'id' => 'new_bookings_trend',
                'label' => 'New bookings trend',
                'metric_id' => KpiRegistry::NEW_BOOKINGS,
                'compatible_chart_types' => ['line', 'column'],
                'data_path' => 'daily',
                'group_by' => 'date',
                'value_field' => 'new_bookings',
                'aggregation' => 'reported',
                'drill_down_filters_field' => 'new_bookings_filters',
            ],
            [
                'id' => 'ai_sessions_by_tool',
                'label' => 'AI sessions by tool',
                'metric_id' => KpiRegistry::AI_SESSIONS,
                'compatible_chart_types' => ['horizontal_bar'],
                'data_path' => 'sessions.by_tool_and_status',
                'group_by' => 'tool_key',
                'value_field' => 'count',
                'aggregation' => 'sum',
                'drill_down_filters_field' => null,
            ],
            [
                'id' => 'booking_status_distribution',
                'label' => 'Booking status distribution',
                'metric_id' => 'bookings_total',
                'scope' => 'snapshot',
                'compatible_chart_types' => ['horizontal_bar'],
                'source' => KpiRegistry::BOOKING_PERFORMANCE_SOURCE,
                'data_path' => 'booking_performance.status_distribution',
                'group_by' => 'status',
                'value_field' => 'value',
                'aggregation' => 'reported',
                'drill_down_filters_field' => 'filters',
            ],
            $this->growthChart('customer_growth_trend', 'Customer growth trend', 'new_customer_accounts'),
            $this->growthChart('provider_growth_trend', 'Provider growth trend', 'new_provider_profiles'),
            [
                'id' => 'marketplace_supply_distribution',
                'label' => 'Marketplace supply distribution',
                'metric_ids' => array_values(MarketplacePerformanceQuery::SUPPLY_METRICS),
                'scope' => 'snapshot',
                'compatible_chart_types' => ['horizontal_bar'],
                'source' => ['endpoint' => KpiRegistry::MARKETPLACE_ENDPOINT],
                'data_path' => 'snapshot',
                'group_by' => 'metric_id',
                'value_field' => 'value',
                'aggregation' => 'reported',
                'drill_down_filters_field' => 'filters',
            ],
            [
                'id' => 'marketplace_participation',
                'label' => 'Marketplace participation',
                'metric_ids' => ['booking_customers', 'providers_receiving_bookings'],
                'scope' => 'period',
                'compatible_chart_types' => ['bar'],
                'source' => ['endpoint' => KpiRegistry::MARKETPLACE_ENDPOINT],
                'data_path' => 'period',
                'group_by' => 'metric_id',
                'value_field' => 'current.value',
                'aggregation' => 'reported',
                'drill_down_filters_field' => 'current.filters',
            ],
            $this->aiTrend('ai_sessions_trend', 'AI sessions trend', KpiRegistry::AI_SESSIONS),
            $this->aiTrend('ai_user_adoption_trend', 'AI user adoption trend', 'new_ai_users'),
            [
                'id' => 'booking_creation_heatmap',
                'label' => 'Bookings created by weekday and hour',
                'metric_id' => KpiRegistry::NEW_BOOKINGS,
                'scope' => 'period',
                'compatible_chart_types' => ['heatmap'],
                'data_path' => 'charts.booking_creation_heatmap.series',
                'group_by' => ['weekday', 'hour'],
                'value_field' => 'value',
                'aggregation' => 'count',
                'drill_down_filters_field' => null,
            ],
        ];
    }

    private function aiTrend(string $id, string $label, string $metricId): array
    {
        return [
            'id' => $id,
            'label' => $label,
            'metric_id' => $metricId,
            'scope' => 'period',
            'compatible_chart_types' => ['line', 'column'],
            'source' => KpiRegistry::AI_PERFORMANCE_SOURCE,
            'data_path' => 'ai_performance.daily',
            'group_by' => 'date',
            'value_field' => $metricId,
            'aggregation' => 'reported',
            'drill_down_filters_field' => null,
        ];
    }

    private function growthChart(string $id, string $label, string $metricId): array
    {
        return [
            'id' => $id,
            'label' => $label,
            'metric_id' => $metricId,
            'scope' => 'period',
            'compatible_chart_types' => ['line', 'column'],
            'source' => ['endpoint' => KpiRegistry::MARKETPLACE_ENDPOINT],
            'data_path' => 'daily',
            'group_by' => 'date',
            'value_field' => $metricId.'.value',
            'aggregation' => 'reported',
            'drill_down_filters_field' => $metricId.'.filters',
        ];
    }
}
