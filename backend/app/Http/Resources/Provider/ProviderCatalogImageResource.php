<?php

namespace App\Http\Resources\Provider;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderCatalogImageResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $image = $this->resource;

        return [
            ...$image->only(['id', 'sort_order', 'is_cover', 'alt_text', 'caption', 'width_px', 'height_px']),
            'url' => route('provider.catalog.images.show', [
                'type' => $request->route('type'),
                'item' => $request->route('item'),
                'image' => $image->id,
            ], false),
        ];
    }
}
