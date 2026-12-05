<?php

namespace App\Services\Catalog;

use App\Models\Equipment;
use App\Models\Package;
use App\Models\Service;
use App\Models\Space;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

final class CatalogReadiness
{
    public function ensurePublishable(Space|Service|Package $listing): void
    {
        abort_unless($this->hasImages($listing) && $this->validListing($listing), 409, 'The listing does not meet publication requirements.');

        $children = $listing instanceof Package ? $listing->items()->with(['space', 'service', 'equipment'])->get() : collect();
        $this->ensurePackageItems($listing, $children);

        $resources = collect([$listing])->concat($children->map(fn ($row) => $row->space ?? $row->service ?? $row->equipment));
        foreach ($resources as $resource) {
            if ($resource instanceof Service && $resource->space_id !== null) {
                $this->ensureOwned($listing, $resource->space);
                abort_unless($this->validListing($resource->space), 409, 'The linked Space does not meet publication requirements.');
                $this->ensureEquipment($listing, $resource->space->spaceEquipment()->with('equipment')->get());
            }
            if ($resource instanceof Space) {
                $this->ensureEquipment($listing, $resource->spaceEquipment()->with('equipment')->get());
            }
            if ($resource instanceof Service) {
                $this->ensureEquipment($listing, $resource->serviceEquipment()->with('equipment')->get());
            }
        }
    }

    public static function usableStock(Equipment $equipment): int
    {
        return max(0, $equipment->stock_quantity - $equipment->out_of_service_quantity);
    }

    public function validListing(Space|Service|Package $listing): bool
    {
        return match (true) {
            $listing instanceof Space => ($listing->hourly_rate > 0 || $listing->daily_rate > 0)
                && filled($listing->address) && filled($listing->city) && $listing->capacity > 0,
            $listing instanceof Service => $listing->price > 0
                && in_array($listing->pricing_unit, ['fixed', 'hourly'], true)
                && in_array($listing->location_mode, ['remote', 'onsite', 'customer_location'], true)
                && ($listing->space_id === null || $listing->location_mode === 'onsite'),
            default => $listing->price > 0 && filled($listing->deliverables),
        };
    }

    private function ensurePackageItems(Model $listing, Collection $children): void
    {
        if (! $listing instanceof Package) {
            return;
        }

        abort_unless($children->contains(fn ($row) => ! $row->is_optional), 409, 'The package needs an included item.');
        foreach ($children as $row) {
            abort_unless(count(array_filter([$row->space_id, $row->service_id, $row->equipment_id])) === 1 && $row->quantity > 0, 409);
            $resource = $row->space ?? $row->service ?? $row->equipment;
            $this->ensureOwned($listing, $resource);

            if ($resource instanceof Equipment) {
                $this->ensureEquipment($listing, collect([$row]));
            } else {
                abort_unless($row->quantity === 1 && $this->validListing($resource), 409, 'A package item is unavailable.');
            }
        }
    }

    private function ensureEquipment(Model $listing, Collection $rows): void
    {
        foreach ($rows as $row) {
            $equipment = $row->equipment;
            $this->ensureOwned($listing, $equipment);
            abort_unless($row->quantity > 0 && $row->quantity <= self::usableStock($equipment) && $this->hasImages($equipment), 409, 'Attached equipment does not meet publication requirements.');
        }
    }

    private function ensureOwned(Model $listing, ?Model $related): void
    {
        abort_unless($related && (int) $related->provider_profile_id === (int) $listing->provider_profile_id, 409, 'A catalog dependency is unavailable.');
    }

    private function hasImages(Model $listing): bool
    {
        $count = $listing->catalogImages()->count();
        return $count >= 1 && $count <= 10;
    }
}
