<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ShowAiOperationsRequest;
use App\Services\Admin\AiPerformanceQuery;
use App\Services\Admin\ReportingPeriod;
use Illuminate\Http\JsonResponse;

class AiOperationsController extends Controller
{
    public function __invoke(ShowAiOperationsRequest $request, AiPerformanceQuery $query): JsonResponse
    {
        $includePerformance = $request->validated('include') === AiPerformanceQuery::INCLUDE;
        $period = new ReportingPeriod($request->validated(), $includePerformance);

        return response()->json($query->report($period, $includePerformance))
            ->header('Cache-Control', 'no-store');
    }
}
