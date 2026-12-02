<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\AdminIntelligenceRequest;
use App\Services\Admin\AnalyticsReport;
use App\Services\Admin\DeterministicAdminInsights;
use App\Services\Admin\GenerateAdminInsights;
use Illuminate\Http\JsonResponse;

class AdminInsightsController extends Controller
{
    public function __invoke(
        AdminIntelligenceRequest $request,
        AnalyticsReport $analytics,
        GenerateAdminInsights $generate,
        DeterministicAdminInsights $deterministic,
    ): JsonResponse {
        if ($request->validated('mode') === 'hybrid') {
            $report = $deterministic->build($request->validated());

            return response()->json([
                'report' => $report,
                ...$generate->generateHybrid($report, $request->user()->getAuthIdentifier()),
            ])->header('Cache-Control', 'private, no-store');
        }

        $report = $analytics->build($request->validated());
        $hasData = array_sum($report['totals']) > 0;

        return response()->json([
            'status' => $hasData ? 'generated' : 'no_data',
            'report' => $report,
            'insights' => $hasData ? $generate->generate($report) : null,
        ])->header('Cache-Control', 'no-store');
    }

    public function show(AdminIntelligenceRequest $request, DeterministicAdminInsights $deterministic): JsonResponse
    {
        return response()->json(['report' => $deterministic->build($request->validated())])
            ->header('Cache-Control', 'private, no-store');
    }
}
