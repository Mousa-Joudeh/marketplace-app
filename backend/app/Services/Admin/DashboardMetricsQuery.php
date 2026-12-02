<?php

namespace App\Services\Admin;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;

class DashboardMetricsQuery
{
    public const KPI_IDS = ['bookings_total', 'spaces_total', 'services_total', 'pending_providers'];

    public function count(string $metric): int
    {
        return match ($metric) {
            'bookings_total' => Booking::query()->count(),
            'spaces_total' => Space::query()->count(),
            'services_total' => Service::query()->count(),
            'pending_providers' => ProviderProfile::query()->where('approval_status', 'pending')->count(),
        };
    }
}
