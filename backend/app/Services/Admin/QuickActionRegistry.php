<?php

namespace App\Services\Admin;

final class QuickActionRegistry
{
    public function all(): array
    {
        return [
            [
                'id' => 'manage_users',
                'label' => 'Manage users',
                'destination' => AdminNavigation::page('users'),
            ],
            [
                'id' => 'provider_approval_queue',
                'label' => 'Provider approval queue',
                'destination' => AdminNavigation::page('work_queue', ['type' => WorkQueueQuery::PENDING_PROVIDERS]),
                'count_metric_id' => 'pending_providers',
            ],
            [
                'id' => 'manage_providers',
                'label' => 'Manage providers',
                'destination' => AdminNavigation::page('providers', ['status' => 'all']),
            ],
            [
                'id' => 'browse_spaces',
                'label' => 'Browse spaces',
                'destination' => AdminNavigation::page('spaces'),
            ],
        ];
    }
}
