<?php

namespace App\Services\Catalog;

use App\Models\BookingItem;
use App\Models\Category;
use App\Models\MarketplaceActivityEvent;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\Service;
use App\Models\Space;
use App\Services\Provider\ProviderPortfolio;
use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Route;

final class PublicCatalog
{
    public const TYPES = ['spaces' => Space::class, 'services' => Service::class, 'packages' => Package::class];

    private const PACKAGE_COMPONENTS = ['space' => 'spaces', 'service' => 'services', 'equipment' => 'equipment'];

    public function eligible(string $type): Builder
    {
        return $this->applyListingEligibility(self::TYPES[$type]::query());
    }

    private function applyListingEligibility(Builder $query): Builder
    {
        return $query->where('status', 'published')
            ->whereHas('category', fn (Builder $category) => $category->where('is_active', true))
            ->whereHas('providerProfile', fn (Builder $profile) => $profile->operational())
            ->where(fn (Builder $listing) => $listing
                ->where('provider_managed', false)
                ->orWhereHas('providerProfile.user', fn (Builder $user) => $user->whereNotNull('email_verified_at')));
    }

    public function search(string $type, array $filters): Builder
    {
        $query = $this->eligible($type);
        if (isset($filters['search'])) {
            $pattern = self::literalSearch($filters['search']);
            $query->where(function (Builder $listing) use ($type, $pattern, $filters): void {
                $listing->whereLike('title', $pattern)->orWhereLike('description', $pattern);
                if (isset($filters['lang'])) {
                    $lang = $filters['lang'];
                    $listing->orWhereLike('translations->'.$lang.'->title', $pattern)
                        ->orWhereLike('translations->'.$lang.'->description', $pattern);
                }
                if ($type === 'packages') {
                    $listing->orWhereHas('category', fn (Builder $category) => $category
                        ->where(fn (Builder $name) => $name->whereLike('name', $pattern)
                            ->when(isset($filters['lang']), fn (Builder $localized) => $localized
                                ->orWhereLike('translations->'.$filters['lang'].'->name', $pattern))));
                }
            });
        }
        if (isset($filters['category'])) {
            $query->whereHas('category', fn (Builder $category) => $category->where('slug', $filters['category']));
        }
        if (isset($filters['provider'])) {
            $query->whereHas('providerProfile', fn (Builder $provider) => $provider->where('slug', $filters['provider']));
        }
        if (isset($filters['city'])) {
            $type === 'spaces'
                ? $query->where('city', $filters['city'])
                : $query->whereHas('providerProfile', fn (Builder $provider) => $provider->where('city', $filters['city']));
        }

        match ($type) {
            'spaces' => $this->filterSpaces($query, $filters),
            'services' => $this->filterServices($query, $filters),
            'packages' => $this->filterPackageComponents($query, $filters),
        };

        if ($type !== 'packages' && isset($filters['equipment_category'])) {
            $relation = $type === 'spaces' ? 'spaceEquipment' : 'serviceEquipment';
            $query->whereHas($relation, fn (Builder $links) => $this->componentLinks(
                $links, $type, 'equipment', $filters['equipment_category'],
            )->where('is_optional', false));
        }

        $sort = $filters['sort'] ?? 'newest';
        $price = $type === 'spaces' ? (($filters['price_unit'] ?? null) === 'daily' ? 'daily_rate' : 'hourly_rate') : 'price';
        if (isset($filters['min_price']) || isset($filters['max_price']) || in_array($sort, ['price', '-price'], true)) {
            $query->where($price, '>', 0)
                ->when(isset($filters['min_price']), fn (Builder $priced) => $priced->where($price, '>=', $filters['min_price']))
                ->when(isset($filters['max_price']), fn (Builder $priced) => $priced->where($price, '<=', $filters['max_price']));
        }

        $this->withRatings($query);
        if (isset($filters['min_rating'])) {
            $query->having('rating_average', '>=', $filters['min_rating']);
        }
        if ($sort === 'rating') {
            $query->withExists(['bookingItems as has_rating' => fn (Builder $items) => $this->attributedReviews($items, $type)])
                ->orderByDesc('has_rating');
        }

        [$field, $direction] = match ($sort) {
            'title', '-title' => ['title', $sort === 'title' ? 'asc' : 'desc'],
            'price', '-price' => [$price, $sort === 'price' ? 'asc' : 'desc'],
            'rating', '-rating' => ['rating_average', $sort === 'rating' ? 'asc' : 'desc'],
            default => ['created_at', 'desc'],
        };

        return $query->orderBy($field, $direction)->orderBy('id', $direction);
    }

    private function filterSpaces(Builder $query, array $filters): void
    {
        if (isset($filters['min_capacity'])) {
            $query->where('capacity', '>=', $filters['min_capacity']);
        }
        if (isset($filters['amenities'])) {
            $query->whereJsonContains('amenities', $filters['amenities']);
        }
        if (isset($filters['bounds'])) {
            ['south' => $south, 'west' => $west, 'north' => $north, 'east' => $east] = $filters['bounds'];
            $query->whereBetween('latitude', [$south, $north]);
            if ($west < $east) {
                $query->whereBetween('longitude', [$west, $east]);
            } else {
                $query->where(fn (Builder $longitude) => $longitude
                    ->whereBetween('longitude', [$west, 180])->orWhereBetween('longitude', [-180, $east]));
            }
        }
    }

    private function filterServices(Builder $query, array $filters): void
    {
        foreach (['location_mode', 'pricing_unit'] as $field) {
            if (isset($filters[$field])) {
                $query->where($field, $filters[$field]);
            }
        }
        if (isset($filters['provider_type'])) {
            $type = $filters['provider_type'] === 'creative' ? 'individual' : 'business';
            $query->whereHas('providerProfile', fn (Builder $provider) => $provider->where('provider_type', $type));
        }
    }

    private function filterPackageComponents(Builder $query, array $filters): void
    {
        foreach (['included_space' => 'space', 'included_service' => 'service', 'equipment_category' => 'equipment'] as $field => $component) {
            if (isset($filters[$field])) {
                $query->whereHas('items', fn (Builder $items) => $this->componentLinks(
                    $items, 'packages', $component, $filters[$field],
                )->where('is_optional', false));
            }
        }
    }

    private function componentLinks(Builder $links, string $parentType, string $component, ?string $filter = null, bool $publicDetails = false): Builder
    {
        $linkTable = $links->getModel()->getTable();
        $owner = self::TYPES[$parentType]::query()->select('provider_profile_id')
            ->whereColumn($parentType.'.id', $linkTable.'.'.str($parentType)->singular().'_id');
        if ($parentType === 'packages') {
            foreach (array_diff(array_keys(self::PACKAGE_COMPONENTS), [$component]) as $other) {
                $links->whereNull($other.'_id');
            }
            if ($publicDetails) {
                $links->where(fn (Builder $duration) => $duration->whereNull('duration_minutes')->orWhereBetween('duration_minutes', [1, 1440]));
                if ($component !== 'equipment') {
                    $links->where('quantity', 1);
                }
            }
        }

        return $links->where('quantity', '>', 0)->whereHas($component, function (Builder $target) use ($component, $owner, $filter, $publicDetails, $parentType, $linkTable): void {
            $table = self::PACKAGE_COMPONENTS[$component];
            $target->where($table.'.provider_profile_id', $owner);
            if ($component === 'equipment') {
                $this->publicEquipment($target, $publicDetails ? $parentType : null, $linkTable);
                $target->when($filter !== null, fn (Builder $equipment) => $equipment
                    ->whereHas('category', fn (Builder $category) => $category->where('slug', $filter)));
            } else {
                $target->whereIn($table.'.id', $this->eligible($table)->select($table.'.id'))
                    ->when($filter !== null, fn (Builder $listing) => $listing->where('slug', $filter));
            }
        });
    }

    private function publicEquipment(Builder $target, ?string $parentType, string $linkTable): void
    {
        $target->whereHas('category', fn (Builder $category) => $category->where('is_active', true))
            ->where(function (Builder $status) use ($parentType, $linkTable): void {
                $status->where('status', 'published');
                if ($parentType === null) {
                    return;
                }

                // Managed publication validates the links. Managed catalog and image writes demote dependents.
                $parent = $this->eligible($parentType)->select($parentType.'.id')->where('provider_managed', true)
                    ->whereColumn($parentType.'.id', $linkTable.'.'.str($parentType)->singular().'_id')
                    ->whereExists(MarketplaceActivityEvent::query()->select('id')
                        ->where('event_type', 'catalog.published')->where('subject_type', $parentType)
                        ->whereColumn('subject_id', $parentType.'.id')
                        ->whereColumn('occurred_at', '>=', $parentType.'.updated_at')
                        ->whereColumn('occurred_at', '>=', $linkTable.'.updated_at')
                        ->whereColumn('occurred_at', '>=', 'equipment.updated_at'));
                $status->orWhere(fn (Builder $draft) => $draft->where('status', 'draft')->whereExists($parent));
            });
    }

    public function composition(Model $parent): HasMany
    {
        return match (true) {
            $parent instanceof Package => $parent->items(),
            $parent instanceof Space => $parent->spaceEquipment(),
            default => $parent->serviceEquipment(),
        };
    }

    public function publicComponents(Model $parent): HasMany
    {
        $type = $parent->getTable();
        $relation = $this->composition($parent);
        $components = $parent instanceof Package ? array_keys(self::PACKAGE_COMPONENTS) : ['equipment'];

        return $relation->where(function (Builder $visible) use ($type, $components): void {
            foreach ($components as $component) {
                $visible->orWhere(fn (Builder $rows) => $this->componentLinks($rows, $type, $component, publicDetails: true));
            }
        })->with($components);
    }

    public function publicLinkedSpace(Service $service): ?Space
    {
        return $this->eligible('spaces')->where('provider_profile_id', $service->provider_profile_id)->find($service->space_id);
    }

    public static function addOnPrice(Model $link): ?array
    {
        $price = $link->addon_price;
        $unit = $link->addon_pricing_unit;

        return $link->is_optional && is_string($price) && preg_match('/\A[0-9]{1,9}\.[0-9]{3}\z/', $price)
            && in_array($unit, ['per_booking', 'per_hour'], true)
            ? ['currency' => 'JOD', 'unit' => $unit, 'unit_price' => $price]
            : null;
    }

    private function withRatings(Builder $query): void
    {
        $type = $query->getModel()->getTable();
        $reviews = fn (Builder $items) => $this->attributedReviews($items, $type);
        $query->withAvg(['bookingItems as rating_average' => $reviews], 'reviews.rating')
            ->withCount(['bookingItems as rating_count' => $reviews]);
    }

    public function listingReviews(string $type, string $slug): array
    {
        $buckets = [];
        foreach (range(1, 5) as $rating) {
            $buckets["bookingItems as rating_{$rating}_count"] = function (Builder $items) use ($type, $rating): void {
                $this->attributedReviews($items, $type);
                $items->where('reviews.rating', $rating);
            };
        }
        $listing = $this->eligible($type)->withCount($buckets)->where('slug', $slug)->firstOrFail();
        abort_unless($listing->slug === $slug, 404);
        $items = $listing->bookingItems()->getQuery();
        $this->attributedReviews($items, $type, $listing);
        $distribution = [];
        foreach (range(1, 5) as $rating) {
            $distribution[] = ['rating' => $rating, 'count' => (int) $listing->{"rating_{$rating}_count"}];
        }

        return [Review::query()->whereIn('reviews.id', $items->select('reviews.id')), $distribution];
    }

    private function attributedReviews(Builder $items, string $type, ?Model $listing = null): void
    {
        $items->join('reviews', 'reviews.booking_id', '=', 'booking_items.booking_id')
            ->join('bookings', 'bookings.id', '=', 'booking_items.booking_id')
            ->where('reviews.status', 'published')->whereNull('reviews.deleted_at')->whereBetween('reviews.rating', [1, 5])
            ->whereNull('booking_items.parent_booking_item_id')
            ->whereNotExists(BookingItem::query()->from('booking_items as other_root')->select('other_root.id')
                ->whereColumn('other_root.booking_id', 'booking_items.booking_id')
                ->whereColumn('other_root.id', '<>', 'booking_items.id')->whereNull('other_root.parent_booking_item_id'));
        if ($listing === null) {
            $items->whereColumn('bookings.provider_profile_id', $type.'.provider_profile_id');
        } else {
            $items->where('bookings.provider_profile_id', $listing->provider_profile_id);
        }
        foreach (array_diff(['spaces', 'services', 'packages', 'equipment'], [$type]) as $other) {
            $items->whereNull('booking_items.'.str($other)->singular().'_id');
        }
    }

    public function withPresentation(Builder $query, bool $detail = false, bool $defaultImages = true, bool $components = true): Builder
    {
        $query->with([
            'category:id,name,slug,translations',
            'providerProfile:id,slug,display_name',
        ]);
        if ($defaultImages) {
            $query->with(['catalogImages' => fn ($images) => $images
                ->orderByDesc('is_cover')->orderBy('sort_order')->orderBy('id')->limit($detail ? 24 : 1)]);
        }
        if ($components && $query->getModel() instanceof Package) {
            foreach (self::PACKAGE_COMPONENTS as $component => $table) {
                $query->withCount(['items as included_'.$table.'_count' => fn (Builder $items) => $this
                    ->componentLinks($items, 'packages', $component, publicDetails: $detail)->where('is_optional', false)]);
            }
        }

        return $query;
    }

    public function loadListImages(Collection $listings, int $limit): void
    {
        if ($listings->isEmpty()) {
            return;
        }
        $key = $listings->first()->catalogImages()->getForeignKeyName();
        $owners = $listings->groupBy('provider_profile_id');
        $listings->load(['catalogImages' => fn ($images) => $images
            ->where(function (Builder $eligible) use ($key, $owners): void {
                foreach ($owners as $owner => $owned) {
                    $eligible->orWhere(fn (Builder $images) => $images->whereIn($key, $owned->modelKeys())
                        ->where('storage_key', 'regexp', '(?-i)\\Aprovider-catalog/v1/'.$owner.'/[0-9a-z]{26}[.](jpg|png|webp)\\z'));
                }
            })->orderByDesc('is_cover')->orderBy('sort_order')->orderBy('id')->limit($limit)]);
    }

    public function find(string $type, string $slug, bool $publicDetails = false): Model
    {
        $query = $this->eligible($type);
        if ($publicDetails) {
            $this->withRatings($query);
        }
        $listing = $this->withPresentation($query, detail: true, components: $publicDetails)->where('slug', $slug)->firstOrFail();
        abort_unless($listing->slug === $slug, 404);
        if ($publicDetails) {
            $listing->setRelation('publicComponents', $this->publicComponents($listing)->orderBy('sort_order')->orderBy('id')->limit(50)->get());
            if ($listing instanceof Service && $listing->space_id !== null) {
                $listing->setRelation('publicLinkedSpace', $this->publicLinkedSpace($listing));
            }
        }

        return $listing;
    }

    public function providers(): Builder
    {
        return ProviderProfile::query()->operational();
    }

    public function providerReviews(string $slug): array
    {
        $buckets = [];
        foreach (range(1, 5) as $rating) {
            $buckets["bookings as rating_{$rating}_count"] = fn (Builder $bookings) => $this->joinPublishedProviderReviews($bookings)
                ->where('public_reviews.rating', $rating);
        }
        $provider = $this->providers()->withCount($buckets)->where('slug', $slug)->firstOrFail();
        abort_unless($provider->slug === $slug, 404);

        $distribution = [];
        foreach (range(1, 5) as $rating) {
            $distribution[] = ['rating' => $rating, 'count' => (int) $provider->{"rating_{$rating}_count"}];
        }

        return [$this->publishedProviderReviews()->whereIn('booking_id', $provider->bookings()->select('bookings.id')), $distribution];
    }

    private function publishedProviderReviews(): Builder
    {
        return Review::query()->where('status', 'published')->whereBetween('rating', [1, 5]);
    }

    private function joinPublishedProviderReviews(Builder $bookings): Builder
    {
        return $bookings->joinSub(
            $this->publishedProviderReviews()->select('booking_id', 'rating'),
            'public_reviews', 'public_reviews.booking_id', '=', 'bookings.id',
        );
    }

    private function withProviderMetrics(Builder $query): Builder
    {
        $reviews = $this->joinPublishedProviderReviews(...);

        return $query->withCount(array_fill_keys(array_keys(self::TYPES), $this->applyListingEligibility(...)))
            ->withAvg(['bookings as rating_average' => $reviews], 'public_reviews.rating')
            ->withCount(['bookings as rating_count' => $reviews]);
    }

    public function providerProfile(string $slug): ProviderProfile
    {
        $provider = $this->withProviderMetrics($this->providers())->where('slug', $slug)->firstOrFail();
        $this->loadProviderSpecializations(new Collection([$provider]), 51);

        return $provider;
    }

    public static function providerMetrics(ProviderProfile $provider): array
    {
        return [
            'type' => match ($provider->provider_type) {
                'individual' => 'creative',
                'business' => 'company',
                default => null,
            },
            'listing_counts' => [
                'spaces' => (int) $provider->spaces_count,
                'services' => (int) $provider->services_count,
                'packages' => (int) $provider->packages_count,
            ],
            'rating' => [
                'average' => $provider->rating_average === null ? null : round((float) $provider->rating_average, 2),
                'count' => (int) $provider->rating_count,
            ],
        ];
    }

    public function providerDirectory(array $filters): LengthAwarePaginator
    {
        $types = array_keys(self::TYPES);
        $query = $this->withProviderMetrics($this->providers()->select(['id', 'slug', 'provider_type', 'display_name', 'city', 'tagline']));

        if (isset($filters['type'])) {
            $query->where('provider_type', $filters['type'] === 'creative' ? 'individual' : 'business');
        }
        if (isset($filters['city'])) {
            $query->where('city', $filters['city']);
        }
        if (isset($filters['search'])) {
            $pattern = self::literalSearch($filters['search']);
            $query->where(function (Builder $provider) use ($pattern, $types, $filters): void {
                $provider->whereLike('display_name', $pattern)->orWhereLike('slug', $pattern)->orWhereLike('tagline', $pattern);
                foreach ($types as $type) {
                    $provider->orWhereHas($type, fn (Builder $listing) => $this->applyListingEligibility($listing)
                        ->whereHas('category', fn (Builder $category) => $category->whereLike('name', $pattern)
                            ->orWhereLike('slug', $pattern)
                            ->when(isset($filters['lang']), fn (Builder $localized) => $localized->orWhereLike(
                                'translations->'.$filters['lang'].'->name', $pattern,
                            ))));
                }
            });
        }
        if (isset($filters['category']) || isset($filters['listing_type'])) {
            $matchingTypes = isset($filters['listing_type']) ? [$filters['listing_type']] : $types;
            $query->where(function (Builder $provider) use ($matchingTypes, $filters): void {
                foreach ($matchingTypes as $type) {
                    $provider->orWhereHas($type, fn (Builder $listing) => $this->applyListingEligibility($listing)
                        ->when(isset($filters['category']), fn (Builder $categorized) => $categorized->whereHas(
                            'category', fn (Builder $category) => $category->where('slug', $filters['category']),
                        )));
                }
            });
        }
        if (isset($filters['min_rating'])) {
            $query->having('rating_average', '>=', $filters['min_rating']);
        }

        $sort = $filters['sort'] ?? 'name';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $column = match (ltrim($sort, '-')) {
            'rating' => 'rating_average',
            'review_count' => 'rating_count',
            default => 'display_name',
        };
        if ($sort === 'rating') {
            $query->withExists(['bookings as has_rating' => $this->joinPublishedProviderReviews(...)])->orderByDesc('has_rating');
        }
        $page = $query->orderBy($column, $direction)->orderBy('id', $direction)
            ->paginate($filters['per_page'] ?? 15)->withQueryString();

        $providers = $page->getCollection();
        $this->loadProviderSpecializations($providers, 12);
        $this->loadDirectoryPortfolio($providers);

        return $page;
    }

    private function loadProviderSpecializations(Collection $providers, int $limit): void
    {
        if ($providers->isEmpty()) {
            return;
        }

        $categories = fn (string $type) => $this->eligible($type)->select('provider_profile_id', 'category_id')
            ->whereIn('provider_profile_id', $providers->modelKeys());
        $pairs = $categories('spaces')->union($categories('services'))->union($categories('packages'));
        $specializations = Category::query()->joinSub($pairs, 'public_categories', 'public_categories.category_id', '=', 'categories.id')
            ->select('categories.id', 'categories.slug', 'categories.name', 'categories.translations', 'public_categories.provider_profile_id')
            ->orderBy('categories.name')->orderBy('categories.id')->groupLimit($limit, 'public_categories.provider_profile_id')
            ->get()->groupBy('provider_profile_id');

        foreach ($providers as $provider) {
            $provider->setRelation('publicSpecializations', $specializations->get($provider->id, collect()));
        }
    }

    public function portfolioListingLinks(ProviderProfile $provider, Collection $items): array
    {
        $links = [];
        foreach (['spaces' => 'space_id', 'services' => 'service_id', 'packages' => 'package_id'] as $type => $key) {
            $ids = $items->pluck($key)->filter()->unique();
            if ($ids->isEmpty()) {
                continue;
            }

            $slugs = $this->eligible($type)->where('provider_profile_id', $provider->id)->whereIn('id', $ids)->pluck('slug', 'id');
            foreach ($items as $item) {
                $slug = $slugs->get($item->{$key});
                if ($slug !== null) {
                    $links[$item->id][] = ['type' => $type, 'slug' => $slug];
                }
            }
        }

        return $links;
    }

    private function loadDirectoryPortfolio(Collection $providers): void
    {
        if ($providers->isEmpty() || ! Route::has('providers.portfolio.index')) {
            return;
        }

        // Preview the standalone items submitted through the public portfolio workflow.
        $providers->load(['portfolioItems' => fn (HasMany $items) => $items
            ->select('id', 'provider_profile_id', 'title', 'media_type', 'media_reference', 'sort_order', 'is_featured')
            ->whereNull(['space_id', 'service_id', 'package_id'])
            ->where(fn (Builder $managed) => $managed
                ->where(fn (Builder $image) => $image->where('media_type', 'image')->whereLike('media_reference', 'm1-portfolio/%'))
                ->orWhere(fn (Builder $video) => $video->where('media_type', 'video')->whereLike('media_reference', 'm1-video:%')))
            ->orderByDesc('is_featured')->orderBy('sort_order')->orderBy('id')->limit(50)]);
    }

    public function providerPortfolioPreview(ProviderProfile $provider): array
    {
        if (! $provider->relationLoaded('portfolioItems')) {
            return [];
        }

        $preview = [];
        foreach ($provider->portfolioItems as $item) {
            $url = match (true) {
                ProviderPortfolio::isManagedImage($item) && Route::has('providers.portfolio.image') =>
                    route('providers.portfolio.image', ['slug' => $provider->slug, 'item' => $item->id], absolute: false),
                $item->media_type === 'video' && str_starts_with($item->media_reference, 'm1-video:') => ProviderPortfolio::videoUrl($item),
                default => null,
            };
            if ($url === null) {
                continue;
            }
            $preview[] = [
                'id' => (string) $item->id,
                'title' => ProviderProfileSummary::publicText($item->title),
                'media_type' => $item->media_type,
                'media_url' => $url,
                'is_featured' => $item->is_featured,
            ];
            if (count($preview) === 3) {
                break;
            }
        }

        return $preview;
    }

    public static function localized(Model $record, string $field, ?string $language): ?string
    {
        return $record->translations[$language][$field] ?? $record->{$field};
    }

    public static function literalSearch(string $text): string
    {
        return '%'.addcslashes($text, '\\%_').'%';
    }
}
