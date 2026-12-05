<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderCatalogCompositionRequest;
use App\Http\Requests\Provider\ProviderCatalogRequest;
use App\Http\Resources\Provider\ProviderCatalogResource;
use App\Services\Provider\ProviderCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

final class ProviderCatalogController extends Controller
{
    public function index(ProviderCatalogRequest $request, ProviderCatalog $catalog, string $type): AnonymousResourceCollection
    {
        return ProviderCatalogResource::collection($catalog->listing(ProviderCatalog::profile($request->user()), $type, $request->validated()));
    }

    public function store(ProviderCatalogRequest $request, ProviderCatalog $catalog, string $type): JsonResponse
    {
        return (new ProviderCatalogResource($catalog->write($request->user(), $type, null, $request->validated())))
            ->response()->setStatusCode(201);
    }

    public function show(Request $request, ProviderCatalog $catalog, string $type, string $item): ProviderCatalogResource
    {
        $listing = ProviderCatalog::find(ProviderCatalog::profile($request->user()), $type, $item);

        return new ProviderCatalogResource($catalog->withComposition($listing));
    }

    public function update(ProviderCatalogRequest $request, ProviderCatalog $catalog, string $type, string $item): ProviderCatalogResource
    {
        return new ProviderCatalogResource($catalog->write($request->user(), $type, $item, $request->validated()));
    }

    public function destroy(Request $request, ProviderCatalog $catalog, string $type, string $item): Response
    {
        $catalog->archive($request->user(), $type, $item);

        return response()->noContent();
    }

    public function replace(ProviderCatalogCompositionRequest $request, ProviderCatalog $catalog, string $type, string $item): JsonResponse
    {
        return response()->json(['data' => ProviderCatalogResource::composition(
            $catalog->replace($request->user(), $type, $item, $request->validated('items')),
        )]);
    }
}
