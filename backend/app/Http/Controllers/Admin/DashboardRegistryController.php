<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Admin\ChartRegistry;
use App\Services\Admin\KpiRegistry;
use App\Services\Admin\QuickActionRegistry;
use Illuminate\Http\JsonResponse;

class DashboardRegistryController extends Controller
{
    public function __invoke(KpiRegistry $kpis, ChartRegistry $charts, QuickActionRegistry $quickActions): JsonResponse
    {
        return response()->json([
            'kpis' => $kpis->all(),
            'charts' => $charts->all(),
            'quick_actions' => $quickActions->all(),
        ])->header('Cache-Control', 'private, no-store');
    }
}
