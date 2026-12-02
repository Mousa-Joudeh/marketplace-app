<?php

namespace App\Services\Admin;

class DashboardPreferenceOptions
{
    public const LABELS = [
        'kpi_ids' => [
            'new_bookings' => 'New bookings',
            'pending_providers' => 'Pending provider approvals',
            'bookings_total' => 'Lifetime bookings',
            'spaces_total' => 'Spaces in the catalog',
            'services_total' => 'Services in the catalog',
            'ai_sessions' => 'AI sessions',
        ],
        'chart_widget_ids' => [
            'new_bookings_trend' => 'New bookings trend',
            'ai_sessions_by_tool' => 'AI sessions by tool',
        ],
        'quick_action_ids' => [
            'manage_users' => 'Manage users',
            'provider_approval_queue' => 'Provider approval queue',
            'manage_providers' => 'Manage providers',
            'browse_spaces' => 'Browse spaces',
        ],
    ];

    public const LIMITS = [
        'kpi_ids' => ['min' => 1, 'max' => 8],
        'chart_widget_ids' => ['min' => 0, 'max' => 4],
        'quick_action_ids' => ['min' => 0, 'max' => 4],
    ];

    public function defaults(): array
    {
        return array_map(array_keys(...), self::LABELS);
    }

    public function options(): array
    {
        return array_map(function (array $labels): array {
            return array_map(
                fn (string $id, string $label): array => ['id' => $id, 'label' => $label],
                array_keys($labels),
                array_values($labels),
            );
        }, self::LABELS);
    }
}
