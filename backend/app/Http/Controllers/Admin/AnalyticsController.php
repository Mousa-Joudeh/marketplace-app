<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ShowBookingAnalyticsRequest;
use App\Services\Admin\AnalyticsReport;
use App\Services\Admin\BookingPerformanceQuery;
use Illuminate\Http\JsonResponse;

class AnalyticsController extends Controller
{
    public function __invoke(ShowBookingAnalyticsRequest $request, AnalyticsReport $analytics): JsonResponse
    {
        $include = $request->validated('include');

        return response()->json($analytics->build(
            $request->validated(),
            $include !== null,
            $include === BookingPerformanceQuery::INCLUDE,
        ))
            ->header('Cache-Control', 'no-store');
    }
}
