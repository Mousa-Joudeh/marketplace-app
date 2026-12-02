<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ShowMarketplaceAnalyticsRequest;
use App\Services\Admin\MarketplacePerformanceQuery;
use App\Services\Admin\ReportingPeriod;
use Illuminate\Http\JsonResponse;

class MarketplaceAnalyticsController extends Controller
{
    public function __invoke(ShowMarketplaceAnalyticsRequest $request, MarketplacePerformanceQuery $performance): JsonResponse
    {
        return response()->json($performance->report(new ReportingPeriod($request->validated())))
            ->header('Cache-Control', 'private, no-store');
    }
}
