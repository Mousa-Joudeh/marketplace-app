<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderActivityRequest;
use App\Services\Provider\ProviderActivity;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderOperationalQueue;
use Illuminate\Http\JsonResponse;

final class ProviderActivityController extends Controller
{
    public function alerts(ProviderActivityRequest $request, ProviderOperationalQueue $queue): JsonResponse
    {
        return $this->queue($request, $queue);
    }

    public function queue(ProviderActivityRequest $request, ProviderOperationalQueue $queue): JsonResponse
    {
        return response()->json(['data' => $queue->items(ProviderCatalog::profile($request->user()), $request->validated('type'))]);
    }

    public function activity(ProviderActivityRequest $request, ProviderActivity $activity): JsonResponse
    {
        $page = $activity->feed(ProviderCatalog::profile($request->user()), $request->validated());

        return response()->json($page);
    }
}
