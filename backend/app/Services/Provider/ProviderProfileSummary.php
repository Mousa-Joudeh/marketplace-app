<?php

namespace App\Services\Provider;

use App\Models\Category;
use App\Models\ProviderProfile;
use Illuminate\Database\Eloquent\Builder;

final class ProviderProfileSummary
{
    private const COMPLETION_FIELDS = ['display_name', 'city', 'tagline', 'bio'];

    public function categories(ProviderProfile $profile): array
    {
        $published = fn (Builder $listing) => $listing->where('provider_profile_id', $profile->id)->where('status', 'published');
        $categories = Category::query()->where('is_active', true)
            ->where(fn (Builder $query) => $query->whereHas('spaces', $published)
                ->orWhereHas('services', $published)
                ->orWhereHas('packages', $published))
            ->orderBy('name')->orderBy('id')->limit(51)->get(['id', 'name', 'slug']);

        return [
            'categories' => $categories->take(50)->map(fn (Category $category) => [
                'id' => (string) $category->id, 'name' => $category->name, 'slug' => $category->slug,
            ])->values()->all(),
            'categories_has_more' => $categories->count() > 50,
        ];
    }

    public function completion(ProviderProfile $profile): array
    {
        $missing = array_values(array_filter(self::COMPLETION_FIELDS, fn (string $field) =>
            trim(self::publicText($profile->{$field}) ?? '') === ''));
        $completed = count(self::COMPLETION_FIELDS) - count($missing);

        return ['completed' => $completed, 'total' => 4, 'percent' => $completed * 25, 'missing_fields' => $missing];
    }

    public static function publicText(?string $text): ?string
    {
        if ($text === null) {
            return null;
        }

        $normalized = preg_replace('/\p{Cf}/u', '', $text);
        $normalized = html_entity_decode($normalized ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $containsContact = preg_match(
            '~[@\x{FF20}]|(?:https?|mailto|tel|sms):\s*|www\.|[\p{L}\p{Nd}-]+\.[a-z]{2,63}(?![\p{L}\p{Nd}])|\b[\p{L}\p{Nd}._+-]+\s*(?:\[at\]|\(at\))|\b(?:whats\s*app|telegram|signal|instagram|snapchat|facebook)\s*[:/]|(?<!\p{Nd})(?:\p{Nd}[\s().+\x{2010}-\x{2015}-]*){6,}\p{Nd}~iu',
            $normalized,
        );

        return $containsContact === 0 ? $text : null;
    }
}
