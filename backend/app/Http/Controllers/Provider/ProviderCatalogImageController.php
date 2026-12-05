<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderCatalogImageRequest;
use App\Http\Resources\Provider\ProviderCatalogImageResource;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderCatalogImages;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderCatalogImageController extends Controller
{
    public function index(Request $request, string $type, string $item): AnonymousResourceCollection
    {
        $listing = ProviderCatalog::find(ProviderCatalog::profile($request->user()), $type, $item);

        return ProviderCatalogImageResource::collection($listing->catalogImages()->orderBy('sort_order')->orderBy('id')->limit(10)->get());
    }

    public function show(Request $request, ProviderCatalogImages $images, string $type, string $item, string $image): StreamedResponse
    {
        return $images->read($request->user(), $type, $item, $image);
    }

    public function store(ProviderCatalogImageRequest $request, ProviderCatalogImages $images, string $type, string $item): JsonResponse
    {
        return (new ProviderCatalogImageResource($images->write($request->user(), $type, $item, null, $request->validated())))
            ->response()->setStatusCode(201);
    }

    public function update(ProviderCatalogImageRequest $request, ProviderCatalogImages $images, string $type, string $item, string $image): ProviderCatalogImageResource
    {
        return new ProviderCatalogImageResource($images->write($request->user(), $type, $item, $image, $request->validated()));
    }

    public function destroy(Request $request, ProviderCatalogImages $images, string $type, string $item, string $image): Response
    {
        $images->delete($request->user(), $type, $item, $image);

        return response()->noContent();
    }
}
