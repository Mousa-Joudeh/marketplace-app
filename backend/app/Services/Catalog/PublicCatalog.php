<?php

namespace App\Services\Catalog;

use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

final class PublicCatalog
{
    public const TYPES = ['spaces' => Space::class, 'services' => Service::class, 'packages' => Package::class];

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
            $query->where(function (Builder $listing) use ($pattern, $filters): void {
                $listing->whereLike('title', $pattern)->orWhereLike('description', $pattern);
                if (isset($filters['lang'])) {
                    $lang = $filters['lang'];
                    $listing->orWhereLike('translations->'.$lang.'->title', $pattern)
                        ->orWhereLike('translations->'.$lang.'->description', $pattern);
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

        [$field, $direction] = match ($filters['sort'] ?? 'newest') {
            'title' => ['title', 'asc'],
            '-title' => ['title', 'desc'],
            default => ['created_at', 'desc'],
        };

        return $query->orderBy($field, $direction)->orderBy('id', $direction);
    }

    public function withPresentation(Builder $query, bool $detail = false): Builder
    {
        return $query->with([
            'category:id,name,slug,translations',
            'providerProfile:id,slug,display_name',
            'catalogImages' => fn ($images) => $images->orderByDesc('is_cover')->orderBy('sort_order')->orderBy('id')->limit($detail ? 24 : 1),
        ]);
    }

    public function find(string $type, string $slug): Model
    {
        $listing = $this->withPresentation($this->eligible($type), true)->where('slug', $slug)->firstOrFail();
        abort_unless($listing->slug === $slug, 404);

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
