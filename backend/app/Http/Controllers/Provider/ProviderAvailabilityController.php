<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderAvailabilityRequest;
use App\Http\Resources\Provider\ProviderAvailabilityResource;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderScheduling;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

final class ProviderAvailabilityController extends Controller
{
    public function index(ProviderAvailabilityRequest $request, ProviderScheduling $schedule): AnonymousResourceCollection
    {
        return ProviderAvailabilityResource::collection($schedule->rules(ProviderCatalog::profile($request->user()), $request->validated()));
    }

    public function slots(ProviderAvailabilityRequest $request, ProviderScheduling $schedule): JsonResponse
    {
        return response()->json(['data' => $schedule->slots(ProviderCatalog::profile($request->user()), $request->validated())]);
    }

    public function store(ProviderAvailabilityRequest $request, ProviderScheduling $schedule): JsonResponse
    {
        return (new ProviderAvailabilityResource($schedule->write($request->user(), null, $request->validated())))
            ->response()->setStatusCode(201);
    }

    public function update(ProviderAvailabilityRequest $request, ProviderScheduling $schedule, string $rule): ProviderAvailabilityResource
    {
        return new ProviderAvailabilityResource($schedule->write($request->user(), $rule, $request->validated()));
    }

    public function destroy(Request $request, ProviderScheduling $schedule, string $rule): Response
    {
        $schedule->write($request->user(), $rule, [], true);

        return response()->noContent();
    }
}
