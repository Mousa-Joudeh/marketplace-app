<?php

namespace App\Http\Resources\Provider;

use App\Services\Provider\ProviderPortfolio;
use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderPortfolioItemResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $url = null;
        if ($this->media_type === 'video') {
            $url = ProviderPortfolio::videoUrl($this->resource);
        } elseif (ProviderPortfolio::isManagedImage($this->resource)) {
            $url = route('providers.portfolio.image', ['slug' => $this->providerProfile->slug, 'item' => $this->id], absolute: false);
        }

        return [
            'id' => (string) $this->id,
            'title' => ProviderProfileSummary::publicText($this->title) ?? '',
            'description' => ProviderProfileSummary::publicText($this->description),
            'media_type' => $this->media_type,
            'media_url' => $url,
            'sort_order' => $this->sort_order,
            'is_featured' => $this->is_featured,
        ];
    }
}
