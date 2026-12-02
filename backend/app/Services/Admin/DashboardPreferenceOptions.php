<?php

namespace App\Services\Admin;

class DashboardPreferenceOptions
{
    private const QUICK_ACTIONS = [
        ['id' => 'manage_users', 'label' => 'Manage users'],
        ['id' => 'provider_approval_queue', 'label' => 'Provider approval queue'],
        ['id' => 'manage_providers', 'label' => 'Manage providers'],
        ['id' => 'browse_spaces', 'label' => 'Browse spaces'],
    ];

    public const LIMITS = [
        'kpi_ids' => ['min' => 1, 'max' => 8],
        'chart_widget_ids' => ['min' => 0, 'max' => 4],
        'quick_action_ids' => ['min' => 0, 'max' => 4],
    ];

    public function __construct(
        private KpiRegistry $kpis,
        private ChartRegistry $charts,
    ) {}

    public function defaults(): array
    {
        return [
            'kpi_ids' => [KpiRegistry::NEW_BOOKINGS, 'pending_providers', 'bookings_total', 'spaces_total', 'services_total', KpiRegistry::AI_SESSIONS],
            'chart_widget_ids' => ['new_bookings_trend', 'ai_sessions_by_tool'],
            'quick_action_ids' => array_column(self::QUICK_ACTIONS, 'id'),
        ];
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
            'quick_action_ids' => self::QUICK_ACTIONS,
        ];
    }
}
