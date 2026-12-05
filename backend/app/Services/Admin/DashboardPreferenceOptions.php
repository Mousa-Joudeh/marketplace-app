<?php

namespace App\Services\Admin;

class DashboardPreferenceOptions
{
    public const FEATURED_KPI = 'featured_kpi_id';

    public const LIMITS = [
        'kpi_ids' => ['min' => 1, 'max' => 8],
        'chart_widget_ids' => ['min' => 0, 'max' => 4],
        'quick_action_ids' => ['min' => 0, 'max' => 4],
    ];

    public function __construct(
        private KpiRegistry $kpis,
        private ChartRegistry $charts,
        private QuickActionRegistry $quickActions,
    ) {}

    public function defaults(): array
    {
        return [
            'kpi_ids' => [KpiRegistry::NEW_BOOKINGS, 'pending_providers', 'bookings_total', 'spaces_total', 'services_total', KpiRegistry::AI_SESSIONS],
            'chart_widget_ids' => ['new_bookings_trend', 'ai_sessions_by_tool'],
            'quick_action_ids' => array_column($this->quickActions->all(), 'id'),
            self::FEATURED_KPI => null,
        ];
    }

    public function layoutFields(): array
    {
        return [...array_keys(self::LIMITS), self::FEATURED_KPI];
    }

    /** @return list<string> */
    public function eligibleFeaturedKpiIds(): array
    {
        return array_column(array_filter(
            $this->kpis->all(),
            fn (array $kpi): bool => $kpi['featured_eligible'],
        ), 'id');
    }

    public function options(): array
    {
        $option = fn (array $definition): array => [
            'id' => $definition['id'],
            'label' => $definition['label'],
        ];

        return [
            'kpi_ids' => array_map($option, $this->kpis->all()),
            'chart_widget_ids' => array_map($option, $this->charts->all()),
            'quick_action_ids' => array_map($option, $this->quickActions->all()),
        ];
    }
}
