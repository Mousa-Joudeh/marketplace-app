<?php

namespace App\Http\Resources\Provider;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Arr;

final class ProviderCatalogResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $listing = $this->resource;
        return [
            ...$listing->only(['id', 'status', 'category_id', 'created_at', 'updated_at']),
            ...$listing->only($listing->getFillable()),
            'currency' => 'JOD',
            ...($listing instanceof \App\Models\Service ? $listing->only(['space_id']) : []),
            'items' => $this->when($listing->relationLoaded('providerComposition'), fn () => self::composition($listing->getRelation('providerComposition'))),
        ];
    }

    public static function composition(iterable $rows): array
    {
        $items = [];
        foreach ($rows as $row) {
            $type = match (true) {
                $row instanceof \App\Models\PackageItem && $row->space_id !== null => 'spaces',
                $row instanceof \App\Models\PackageItem && $row->service_id !== null => 'services',
                default => 'equipment',
            };
            $column = match ($type) {
                'spaces' => 'space_id',
                'services' => 'service_id',
                default => 'equipment_id',
            };
            $items[] = [
                'id' => $row->{$column},
                'type' => $type,
                ...Arr::only($row->attributesToArray(), ['quantity', 'is_optional', 'addon_price', 'addon_pricing_unit', 'notes', 'sort_order', 'duration_minutes']),
            ];
        }
        return $items;
    }
}
