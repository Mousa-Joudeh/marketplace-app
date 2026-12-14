<?php

namespace App\Http\Resources\Provider;

use App\Models\Category;
use App\Models\ProviderProfile;
use App\Services\Catalog\PublicCatalog;
use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderProfileResource extends JsonResource
{
    public function __construct(ProviderProfile $resource, private bool $publicProfile = false)
    {
        parent::__construct($resource);
    }

    public function toArray(Request $request): array
    {
        $data = [
            'id' => (string) $this->id,
            'slug' => $this->slug,
            'display_name' => ProviderProfileSummary::publicText($this->display_name) ?? '',
            'city' => ProviderProfileSummary::publicText($this->city) ?? '',
            'district' => ProviderProfileSummary::publicText($this->district),
            'tagline' => ProviderProfileSummary::publicText($this->tagline),
            'bio' => ProviderProfileSummary::publicText($this->bio),
        ];

        if ($this->publicProfile) {
            $categories = $this->publicSpecializations;

            return $data + [
                'categories' => $categories->take(50)->map(fn (Category $category) => [
                    'id' => (string) $category->id, 'name' => $category->name, 'slug' => $category->slug,
                ])->values()->all(),
                'categories_has_more' => $categories->count() > 50,
            ] + PublicCatalog::providerMetrics($this->resource);
        }

        $summary = app(ProviderProfileSummary::class);
        $data += $summary->categories($this->resource);

        if ($request->routeIs('provider.profile.show', 'provider.profile.update')) {
            $data['completion'] = $summary->completion($this->resource);
        }

        return $data;
    }
}
