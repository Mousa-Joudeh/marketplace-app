<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ListWorkQueueRequest;
use App\Services\Admin\WorkQueueQuery;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;

class WorkQueueController extends Controller
{
    public function __invoke(ListWorkQueueRequest $request, WorkQueueQuery $queue): JsonResponse
    {
        $filters = $request->validated();

        if (isset($filters['view'])) {
            return response()->json($queue->smart($filters, $request->asOf()))
                ->header('Cache-Control', 'private, no-store');
        }

        return response()->json($queue->legacy(
            $filters['type'] ?? WorkQueueQuery::PENDING_PROVIDERS,
            CarbonImmutable::now('UTC'),
        ))->header('Cache-Control', 'no-store');
    }
}
