<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\MarketplaceListRequest;
use App\Http\Resources\Customer\MarketplaceListingResource;
use App\Models\Category;
use App\Models\Review;
use App\Services\Catalog\PublicCatalog;
use App\Services\Provider\ProviderCatalogImages;
use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class MarketplaceController
{
    public function listings(MarketplaceListRequest $request, PublicCatalog $catalog, ?string $type = null): JsonResponse
    {
        $filters = $request->validated();
        $page = function (string $kind) use ($catalog, $filters, $type) {
            $page = $catalog->withPresentation($catalog->search($kind, $filters), defaultImages: ! isset($filters['image_limit']))
                ->paginate($filters['per_page'] ?? ($type ? 15 : 6))
                ->withPath(route('marketplace.listings', ['type' => $kind]))->withQueryString();
            if (isset($filters['image_limit'])) {
                $catalog->loadListImages($page->getCollection(), (int) $filters['image_limit']);
            }

            return $page;
        };

        if ($type !== null) {
            return MarketplaceListingResource::collection($page($type))->response();
        }

        $groups = [];
        foreach (array_keys(PublicCatalog::TYPES) as $kind) {
            $groups[$kind] = MarketplaceListingResource::collection($page($kind))->response()->getData(true);
        }

        return response()->json(['data' => $groups]);
    }

    public function listing(MarketplaceListRequest $request, PublicCatalog $catalog, string $type, string $slug): MarketplaceListingResource
    {
        return new MarketplaceListingResource(DB::transaction(fn () => $catalog->find($type, $slug, publicDetails: true)));
    }

    public function categories(MarketplaceListRequest $request): JsonResponse
    {
        $filters = $request->validated();
        $query = Category::query()->where('is_active', true)->with('parent:id,slug')
            ->where(fn (Builder $category) => $category->whereNull('parent_id')
                ->orWhereHas('parent', fn (Builder $parent) => $parent->where('is_active', true)));
        if (isset($filters['search'])) {
            $query->where(fn (Builder $category) => $category
                ->whereLike('name', PublicCatalog::literalSearch($filters['search']))
                ->orWhereLike('slug', PublicCatalog::literalSearch($filters['search']))
                ->when(isset($filters['lang']), fn ($localized) => $localized->orWhereLike(
                    'translations->'.$filters['lang'].'->name', PublicCatalog::literalSearch($filters['search']),
                )));
        }

        return response()->json($query->orderBy('sort_order')->orderBy('id')
            ->paginate($filters['per_page'] ?? 15)->withQueryString()->through(fn (Category $category) => [
                'slug' => $category->slug,
                'parent_slug' => $category->parent?->slug,
                'name' => PublicCatalog::localized($category, 'name', $filters['lang'] ?? null),
                'description' => PublicCatalog::localized($category, 'description', $filters['lang'] ?? null),
                'icon_key' => $category->icon_key,
            ]));
    }

    public function providers(MarketplaceListRequest $request, PublicCatalog $catalog): JsonResponse
    {
        $filters = $request->validated();
        $query = $catalog->providers();
        if (isset($filters['type'])) {
            $query->where('provider_type', $filters['type'] === 'creative' ? 'individual' : 'business');
        }
        if (isset($filters['search'])) {
            $pattern = PublicCatalog::literalSearch($filters['search']);
            $query->where(fn (Builder $provider) => $provider->whereLike('display_name', $pattern)->orWhereLike('slug', $pattern));
        }
        if (isset($filters['city'])) {
            $query->where('city', $filters['city']);
        }
        $direction = ($filters['sort'] ?? '') === '-name' ? 'desc' : 'asc';

        return response()->json($query->orderBy('display_name', $direction)->orderBy('id', $direction)
            ->paginate($filters['per_page'] ?? 15)->withQueryString()->through(fn ($provider) => [
                'slug' => $provider->slug,
                'type' => match ($provider->provider_type) {
                    'individual' => 'creative',
                    'business' => 'company',
                    default => null,
                },
                'display_name' => ProviderProfileSummary::publicText($provider->display_name),
                'city' => ProviderProfileSummary::publicText($provider->city),
                'tagline' => ProviderProfileSummary::publicText($provider->tagline),
            ]));
    }

    public function reviews(MarketplaceListRequest $request, PublicCatalog $catalog, string $slug): JsonResponse
    {
        $provider = $catalog->providers()->where('slug', $slug)->firstOrFail();
        abort_unless($provider->slug === $slug, 404);
        $filters = $request->validated();
        $published = Review::query()->whereIn('booking_id', $provider->bookings()->select('bookings.id')->getQuery())
            ->where('status', 'published')->whereBetween('rating', [1, 5]);
        $summary = (clone $published)->count();
        $average = (clone $published)->avg('rating');
        if (isset($filters['rating'])) {
            $published->where('rating', $filters['rating']);
        }

        return response()->json($this->publicReviewPage($published, $filters['per_page'] ?? 15) + [
            'summary' => ['count' => $summary, 'average' => $average === null ? null : round((float) $average, 2)],
        ]);
    }

    public function listingReviews(MarketplaceListRequest $request, PublicCatalog $catalog, string $type, string $slug): JsonResponse
    {
        return DB::transaction(function () use ($request, $catalog, $type, $slug): JsonResponse {
            $filters = $request->validated();
            [$published, $distribution] = $catalog->listingReviews($type, $slug);
            $total = $weighted = 0;
            foreach ($distribution as $bucket) {
                $total += $bucket['count'];
                $weighted += $bucket['rating'] * $bucket['count'];
            }
            if (isset($filters['rating'])) {
                $published->where('rating', $filters['rating']);
            }

            return response()->json($this->publicReviewPage($published, $filters['per_page'] ?? 15) + [
                'summary' => ['count' => $total, 'average' => $total === 0 ? null : round($weighted / $total, 2), 'distribution' => $distribution],
            ]);
        });
    }

    private function publicReviewPage(Builder $reviews, int $perPage): array
    {
        return $reviews->orderByDesc('created_at')->orderByDesc('id')
            ->paginate($perPage)->withQueryString()->through(fn (Review $review) => [
                'id' => (string) $review->id,
                'rating' => $review->rating,
                'title' => ProviderProfileSummary::publicText($review->title),
                'comment' => ProviderProfileSummary::publicText($review->comment),
                'provider_reply' => ProviderProfileSummary::publicText($review->provider_reply),
                'is_anonymous' => $review->is_anonymous,
                'reviewed_at' => $review->created_at?->toISOString(),
            ])->toArray();
    }

    public function image(PublicCatalog $catalog, string $type, string $slug, string $image): StreamedResponse
    {
        $listing = $catalog->find($type, $slug);
        $key = $listing->catalogImages()->findOrFail($image)->storage_key;
        abort_unless(is_string($key) && ProviderCatalogImages::isManagedKey($key)
            && str_starts_with($key, 'provider-catalog/v1/'.$listing->provider_profile_id.'/'), 404);
        $disk = Storage::disk('provider-catalog');
        abort_unless($disk->fileExists($key), 404);
        $mime = $disk->mimeType($key);
        abort_unless(in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true), 404);

        return $disk->response($key, 'listing-image', [
            'Content-Type' => $mime,
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
