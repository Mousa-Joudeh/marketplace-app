<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\BatchAnalyticsRequest;
use App\Services\Admin\BatchAnalyticsReport;
use Illuminate\Http\JsonResponse;

class BatchAnalyticsController extends Controller
{
    public function __invoke(BatchAnalyticsRequest $request, BatchAnalyticsReport $report): JsonResponse
    {
        return response()->json($report->build($request->validated()))
            ->header('Cache-Control', 'private, no-store');
    }
}
