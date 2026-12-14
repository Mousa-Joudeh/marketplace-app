<?php

namespace App\Http\Controllers\Provider;

use App\Http\Requests\Provider\ProviderListRequest;
use App\Http\Requests\Provider\SavePortfolioItemRequest;
use App\Http\Resources\Provider\ProviderPortfolioItemResource;
use App\Models\ProviderProfile;
use App\Services\Catalog\PublicCatalog;
use App\Services\Provider\ProviderPortfolio;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class ProviderPortfolioController
{
    public function index(ProviderListRequest $request, ProviderPortfolio $portfolio): JsonResponse
    {
        $profile = $request->user()->providerProfile()->operational()->firstOrFail();

        return $this->indexResponse($request, $profile, $portfolio);
    }

    public function publicIndex(ProviderListRequest $request, string $slug, ProviderPortfolio $portfolio, PublicCatalog $catalog): JsonResponse
    {
        $profile = ProviderProfile::query()->operational()->where('slug', $slug)->firstOrFail();

        return $this->indexResponse($request, $profile, $portfolio, $catalog);
    }

    public function store(SavePortfolioItemRequest $request, ProviderPortfolio $portfolio): JsonResponse
    {
        $item = $portfolio->create($request->user(), $request->validated());

        return (new ProviderPortfolioItemResource($item))->response()->setStatusCode(201)->header('Cache-Control', 'no-store');
    }

    public function update(SavePortfolioItemRequest $request, string $item, ProviderPortfolio $portfolio): JsonResponse
    {
        $updated = $portfolio->update($request->user(), $item, $request->validated());

        return (new ProviderPortfolioItemResource($updated))->response()->header('Cache-Control', 'no-store');
    }

    public function destroy(Request $request, string $item, ProviderPortfolio $portfolio): Response
    {
        $portfolio->delete($request->user(), $item);

        return response()->noContent(204, ['Cache-Control' => 'no-store']);
    }

    public function image(string $slug, string $item, ProviderPortfolio $portfolio): Response
    {
        [$bytes, $mime] = $portfolio->publicImage($slug, $item);

        return response($bytes, 200, [
            'Content-Type' => $mime,
            'Content-Length' => (string) strlen($bytes),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'no-store',
        ]);
    }

    private function indexResponse(ProviderListRequest $request, ProviderProfile $profile, ProviderPortfolio $portfolio, ?PublicCatalog $catalog = null): JsonResponse
    {
        $page = $portfolio->list($profile, $request->validated(), includeListingKeys: $catalog !== null);
        $links = $catalog?->portfolioListingLinks($profile, $page->getCollection()) ?? [];
        $page->through(function ($item) use ($request, $profile, $links): array {
            $data = (new ProviderPortfolioItemResource($item->setRelation('providerProfile', $profile)))->resolve($request);
            if (isset($links[$item->id])) {
                $data['listing_links'] = $links[$item->id];
            }

            return $data;
        });

        return response()->json([
            'data' => $page->items(),
            'meta' => [
                'page' => $page->currentPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'last_page' => $page->lastPage(),
            ],
        ], 200, ['Cache-Control' => 'no-store']);
    }
}
