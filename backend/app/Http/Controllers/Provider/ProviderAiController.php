<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderAiRequest;
use App\Services\Provider\ProviderAi;
use App\Services\Provider\ProviderAiRegistry;
use Illuminate\Http\JsonResponse;

final class ProviderAiController extends Controller
{
    public function tools(ProviderAiRequest $request, ProviderAi $ai, ProviderAiRegistry $registry): JsonResponse
    {
        return response()->json(['data' => $ai->available($request->user()) ? $registry->tools() : []])
            ->header('Cache-Control', 'private, no-store');
    }

    public function invoke(ProviderAiRequest $request, string $tool, ProviderAi $ai): JsonResponse
    {
        return response()->json(['data' => $ai->invoke($request->user(), $tool, $request->validated())])
            ->header('Cache-Control', 'private, no-store');
    }
}
