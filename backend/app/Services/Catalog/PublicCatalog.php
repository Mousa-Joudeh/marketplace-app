<?php

namespace App\Services\Catalog;

use App\Models\BookingItem;
use App\Models\MarketplaceActivityEvent;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\Service;
use App\Models\Space;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class PublicCatalog
{
    public const TYPES = ['spaces' => Space::class, 'services' => Service::class, 'packages' => Package::class];

    private const PACKAGE_COMPONENTS = ['space' => 'spaces', 'service' => 'services', 'equipment' => 'equipment'];

    public function eligible(string $type): Builder
    {
        return self::TYPES[$type]::query()->where('status', 'published')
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

    public static function localized(Model $record, string $field, ?string $language): ?string
    {
        return $record->translations[$language][$field] ?? $record->{$field};
    }

    public static function literalSearch(string $text): string
    {
        return '%'.addcslashes($text, '\\%_').'%';
    }
}
