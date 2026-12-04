<?php

namespace App\Http\Resources\Provider;

use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderProfileResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $summary = app(ProviderProfileSummary::class);
        $data = [
            'id' => (string) $this->id,
            'slug' => $this->slug,
            'display_name' => ProviderProfileSummary::publicText($this->display_name) ?? '',
            'city' => ProviderProfileSummary::publicText($this->city) ?? '',
            'district' => ProviderProfileSummary::publicText($this->district),
            'tagline' => ProviderProfileSummary::publicText($this->tagline),
            'bio' => ProviderProfileSummary::publicText($this->bio),
        ] + $summary->categories($this->resource);

        if ($request->routeIs('provider.profile.show', 'provider.profile.update')) {
            $data['completion'] = $summary->completion($this->resource);
        }

        return $data;
    }
}
