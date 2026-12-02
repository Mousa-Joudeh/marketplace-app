<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ListMarketplaceActivityRequest;
use App\Services\Admin\MarketplaceActivityQuery;
use Illuminate\Http\JsonResponse;

class MarketplaceActivityController extends Controller
{
    public function __invoke(ListMarketplaceActivityRequest $request, MarketplaceActivityQuery $activity): JsonResponse
    {
        return response()->json($activity->feed($request->filters(), $request->routeIs('admin.audit-log'), $request->cursor()))
            ->header('Cache-Control', 'private, no-store');
    }
}
