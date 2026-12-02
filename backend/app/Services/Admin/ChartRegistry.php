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
        ];
    }
}
