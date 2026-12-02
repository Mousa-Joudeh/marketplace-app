<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Admin\ChartRegistry;
use App\Services\Admin\KpiRegistry;
use Illuminate\Http\JsonResponse;

class DashboardRegistryController extends Controller
{
    public function __invoke(KpiRegistry $kpis, ChartRegistry $charts): JsonResponse
    {
        return response()->json([
            'kpis' => $kpis->all(),
            'charts' => $charts->all(),
        ])->header('Cache-Control', 'private, no-store');
    }
}
