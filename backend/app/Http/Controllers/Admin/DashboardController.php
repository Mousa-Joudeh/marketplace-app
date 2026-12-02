<?php

namespace App\Http\Controllers\Admin;

use App\Models\Booking;
use App\Services\Admin\DashboardMetricsQuery;
use Illuminate\Http\JsonResponse;

class DashboardController
{
    public function __invoke(DashboardMetricsQuery $metrics): JsonResponse
    {
        $recentBookings = Booking::query()
            ->latest()
            ->orderByDesc('id')
            ->limit(5)
            ->get(['id', 'reference', 'status', 'created_at']);

        return response()->json([
            'metrics' => [
                'bookings' => $metrics->count('bookings_total'),
                'spaces' => $metrics->count('spaces_total'),
                'services' => $metrics->count('services_total'),
                'pending_providers' => $metrics->count('pending_providers'),
            ],
            'recent_bookings' => $recentBookings,
        ])->header('Cache-Control', 'no-store');
    }
}
