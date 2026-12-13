<?php

namespace App\Http\Resources\Customer;

use App\Models\Package;
use App\Models\Service;
use App\Models\Space;
use App\Services\Catalog\BookingQuote;
use App\Services\Catalog\PublicCatalog;
use App\Services\Provider\ProviderCatalogImages;
use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class MarketplaceListingResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $listing = $this->resource;
        $type = $listing->getTable();
        $language = $request->query('lang');
        $pricing = match (true) {
            $listing instanceof Space => ['hourly_rate' => $listing->hourly_rate, 'daily_rate' => $listing->daily_rate],
            $listing instanceof Service => ['price' => $listing->price, 'unit' => $listing->pricing_unit, 'add_on_only' => $listing->is_addon_only],
            $listing instanceof Package => ['price' => $listing->price, 'unit' => 'fixed'],
        };

        return [
            'id' => (string) $listing->id,
            'type' => $type,
            'slug' => $listing->slug,
            'title' => PublicCatalog::localized($listing, 'title', $language),
            'description' => PublicCatalog::localized($listing, 'description', $language),
            'category' => ['name' => PublicCatalog::localized($listing->category, 'name', $language), 'slug' => $listing->category->slug],
            'provider' => [
                'slug' => $listing->providerProfile->slug,
                'display_name' => ProviderProfileSummary::publicText($listing->providerProfile->display_name),
            ],
            'pricing' => ['currency' => 'JOD'] + $pricing,
            'rating' => [
                'average' => $listing->rating_average === null ? null : (float) $listing->rating_average,
                'count' => (int) $listing->rating_count,
            ],
            'details' => match (true) {
                $listing instanceof Space => $listing->only(['city', 'district', 'capacity', 'area_sqm', 'amenities', 'house_rules', 'latitude', 'longitude']),
                $listing instanceof Service => $listing->only(['service_kind', 'location_mode', 'deliverables', 'scope_limits', 'client_requirements', 'estimated_duration_minutes']),
                $listing instanceof Package => $listing->only(['deliverables', 'scope_limits', 'client_requirements', 'session_duration_minutes', 'max_participants']),
            },
            $this->mergeWhen($listing->relationLoaded('publicComponents'), fn () => [
                'booking_configuration' => BookingQuote::configuration($listing),
                'delivery_turnaround_days' => $listing->delivery_turnaround_days,
                'revision_limit' => $listing->revision_limit,
            ]),
            $this->mergeWhen($listing instanceof Package, fn () => [
                'component_summary' => [
                    'spaces' => (int) $listing->included_spaces_count,
                    'services' => (int) $listing->included_services_count,
                    'equipment' => (int) $listing->included_equipment_count,
                ],
            ]),
            'components' => $this->when($listing->relationLoaded('publicComponents'), fn () => $listing->publicComponents
                ->map(function ($item) use ($listing, $language) {
                    $component = $item->equipment_id !== null ? $item->equipment : ($item->space ?? $item->service);
                    if ($component === null || (string) $component->provider_profile_id !== (string) $listing->provider_profile_id) {
                        return null;
                    }

                    return [
                        'type' => $component->getTable(),
                        'title' => $item->equipment_id === null
                            ? PublicCatalog::localized($component, 'title', $language)
                            : ProviderProfileSummary::publicText($component->title),
                        'slug' => $component->getAttribute('slug'),
                        'quantity' => $item->quantity,
                        'optional' => $item->is_optional,
                        'duration_minutes' => $item->duration_minutes,
                        'add_on' => ($price = PublicCatalog::addOnPrice($item)) === null ? null : [
                            'id' => $listing->getTable().':'.$item->id,
                            ...$price,
                        ],
                    ];
                })->filter()->when($listing->relationLoaded('publicLinkedSpace') && $listing->publicLinkedSpace !== null,
                    fn ($components) => $components->prepend([
                        'type' => 'spaces',
                        'title' => PublicCatalog::localized($listing->publicLinkedSpace, 'title', $language),
                        'slug' => $listing->publicLinkedSpace->slug,
                        'quantity' => 1,
                        'optional' => false,
                        'duration_minutes' => null,
                        'add_on' => null,
                    ]))->values()),
            'images' => $listing->catalogImages->filter(fn ($image) => ProviderCatalogImages::isManagedKey($image->storage_key ?? '')
                && str_starts_with($image->storage_key, 'provider-catalog/v1/'.$listing->provider_profile_id.'/'))->map(fn ($image) => [
                    'url' => route('marketplace.image', ['type' => $type, 'slug' => $listing->slug, 'image' => $image->id], absolute: false),
                    'alt_text' => $image->alt_text,
                    'caption' => $image->caption,
                ])->values(),
        ];
    }
}
