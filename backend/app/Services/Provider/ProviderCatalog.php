<?php

namespace App\Services\Provider;

use App\Models\Category;
use App\Models\Equipment;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use App\Services\Catalog\CatalogReadiness;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ProviderCatalog
{
    public const TYPES = ['spaces', 'services', 'equipment', 'packages'];

    public function __construct(private RecordMarketplaceActivity $activity, private ProviderScheduling $scheduling) {}

    public static function profile(User $owner): ProviderProfile
    {
        return $owner->providerProfile()->operational()->firstOrFail();
    }

    public static function transaction(User $owner, Closure $operation): mixed
    {
        return DB::transaction(function () use ($owner, $operation): mixed {
            $profile = ProviderProfile::lockOperationalFor($owner);
            $account = $profile->user()->sharedLock()->first();
            abort_unless($account?->hasVerifiedEmail(), 403, 'A verified email address is required.');

            return $operation($profile);
        }, 3);
    }

    public static function query(ProviderProfile $profile, string $type): HasMany
    {
        abort_unless(in_array($type, self::TYPES, true), 404);
        return $profile->{$type}();
    }

    public static function find(ProviderProfile $profile, string $type, string|int $id, bool $lock = false): Model
    {
        $query = self::query($profile, $type);
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->findOrFail($id);
    }

    public function listing(ProviderProfile $profile, string $type, array $filters): LengthAwarePaginator
    {
        $query = self::query($profile, $type);
        foreach (['status', 'category_id'] as $column) {
            if (isset($filters[$column])) {
                $query->where($column, $filters[$column]);
            }
        }
        if (isset($filters['search'])) {
            $pattern = '%'.strtr($filters['search'], ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->where(function (Builder $listing) use ($pattern, $type): void {
                $listing->whereRaw("title LIKE ? ESCAPE '!'", [$pattern]);
                if ($type !== 'equipment') {
                    $listing->orWhereRaw("slug LIKE ? ESCAPE '!'", [$pattern]);
                }
            });
        }

        $sort = $filters['sort'] ?? '-created_at';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';

        return $query->orderBy(ltrim($sort, '-'), $direction)->orderBy('id', $direction)
            ->paginate($filters['per_page'] ?? 15)->appends($filters);
    }

    public function write(User $owner, string $type, ?string $id, array $fields): Model
    {
        return self::transaction($owner, function (ProviderProfile $profile) use ($owner, $type, $id, $fields): Model {
            $listing = $id === null ? self::query($profile, $type)->make() : self::find($profile, $type, $id, true);
            $items = $fields['items'] ?? null;
            unset($fields['items']);

            foreach (['bookable_from', 'bookable_until'] as $instant) {
                if (isset($fields[$instant])) {
                    $fields[$instant] = CarbonImmutable::parse($fields[$instant])->utc();
                }
            }
            $listing->fill($fields);
            if (isset($fields['category_id'])) {
                $category = Category::query()->where('is_active', true)->sharedLock()->find($fields['category_id']);
                $this->validate($category !== null, 'category_id', 'Select an active category.');
                $listing->category_id = $category->getKey();
            }
            if (array_key_exists('space_id', $fields)) {
                if ($fields['space_id'] !== null) {
                    self::find($profile, 'spaces', $fields['space_id']);
                }
                $listing->space_id = $fields['space_id'];
            }

            $this->validateListing($profile, $listing);
            if ($id === null) {
                $listing->status = 'draft';
                if (! $listing instanceof Equipment) {
                    $listing->slug = (Str::slug(Str::limit($listing->title, 200, '')) ?: 'listing').'-'.strtolower((string) Str::ulid());
                    $listing->provider_managed = true;
                }
                $listing->saveOrFail();
                if ($items !== null) {
                    $this->replaceRows($profile, $listing, $items);
                }
                $this->activity->recordProviderOperation('catalog.created', $listing, $owner->id);
            } elseif ($listing->isDirty()) {
                $this->markChanged($profile, $listing, $owner->id);
            }

            return $this->withComposition($listing->refresh());
        });
    }

    public function replace(User $owner, string $type, string $id, array $items): Collection
    {
        return self::transaction($owner, function (ProviderProfile $profile) use ($owner, $type, $id, $items): Collection {
            $listing = self::find($profile, $type, $id, true);
            $this->replaceRows($profile, $listing, $items);
            $this->markChanged($profile, $listing, $owner->id);

            return $this->composition($listing)->orderBy('sort_order')->orderBy('id')->get();
        });
    }

    public function withComposition(Model $listing): Model
    {
        if (! $listing instanceof Equipment) {
            $listing->setRelation('providerComposition', $this->composition($listing)->orderBy('sort_order')->orderBy('id')->limit(51)->get());
        }

        return $listing;
    }

    public function archive(User $owner, string $type, string $id): void
    {
        self::transaction($owner, function (ProviderProfile $profile) use ($owner, $type, $id): void {
            $listing = self::find($profile, $type, $id, true);
            abort_if($this->dependents($profile, $listing)->isNotEmpty(), 409, 'Remove live catalog dependencies before archiving.');
            $this->scheduling->protectArchive($profile, $listing);
            abort_unless($listing->delete(), 500);
            if (! $listing instanceof Equipment) {
                $target = match ($type) {
                    'spaces' => 'space_id', 'services' => 'service_id', 'packages' => 'package_id',
                };
                $profile->availabilities()->where($target, $listing->id)->where('is_active', true)
                    ->update(['is_active' => false]);
            }
            $this->activity->recordProviderOperation('catalog.archived', $listing, $owner->id);
        });
    }

    public function markChanged(ProviderProfile $profile, Model $listing, int $actor): void
    {
        foreach (collect([$listing])->concat($this->dependents($profile, $listing)) as $resource) {
            $operation = 'catalog.updated';
            if (! $resource instanceof Equipment) {
                if ($resource->status === 'published') {
                    $resource->status = 'draft';
                    $operation = 'catalog.demoted';
                }
                $resource->provider_managed = true;
            }

            if ($resource === $listing || $resource->isDirty()) {
                $resource->saveOrFail();
                $this->activity->recordProviderOperation($operation, $resource, $actor);
            }
        }
    }

    private function validateListing(ProviderProfile $profile, Model $listing): void
    {
        if ($listing instanceof Space) {
            $this->validate($listing->hourly_rate > 0 || $listing->daily_rate > 0, 'hourly_rate', 'Set an hourly or a daily rate.');
        }
        if ($listing instanceof Service) {
            $this->validate($listing->space_id === null || $listing->location_mode === 'onsite', 'space_id', 'Only an onsite service can link to a Space.');
            if ($listing->space_id !== null) {
                self::find($profile, 'spaces', $listing->space_id);
            }
            if (! $listing->exists && $listing->is_addon_only === null) {
                $listing->is_addon_only = false;
            }
        }
        if ($listing instanceof Space || $listing instanceof Service) {
            $this->validate($listing->min_booking_minutes === null || $listing->max_booking_minutes === null
                || $listing->min_booking_minutes <= $listing->max_booking_minutes, 'max_booking_minutes', 'The maximum must be at least the minimum.');
        }
        if ($listing instanceof Package) {
            $this->validate($listing->bookable_from === null || $listing->bookable_until === null
                || $listing->bookable_from->lt($listing->bookable_until), 'bookable_until', 'The booking window must end after it starts.');
        }
        if ($listing instanceof Equipment) {
            $this->validate($listing->out_of_service_quantity <= $listing->stock_quantity, 'out_of_service_quantity', 'Unavailable quantity cannot exceed stock.');
            if ($listing->inventory_code !== null) {
                $duplicate = $profile->equipment()->withTrashed()->where('inventory_code', $listing->inventory_code);
                if ($listing->exists) {
                    $duplicate->whereKeyNot($listing->id);
                }
                $this->validate(! $duplicate->exists(), 'inventory_code', 'This inventory code is already in use.');
            }

            if ($listing->exists && CatalogReadiness::usableStock($listing) < (int) $listing->getOriginal('stock_quantity') - (int) $listing->getOriginal('out_of_service_quantity')) {
                $this->scheduling->protectEquipmentStock($profile, $listing);
            }
        }
    }

    private function replaceRows(ProviderProfile $profile, Model $listing, array $items): void
    {
        $package = $listing instanceof Package;
        $this->validate(! $package || collect($items)->contains(fn ($row) => ! $row['is_optional']), 'items', 'Include at least one package item.');
        $relation = $this->composition($listing);
        $rows = [];
        foreach ($items as $index => $item) {
            $type = $package ? $item['type'] : 'equipment';
            $resource = self::find($profile, $type, $item['id']);
            $optional = (bool) $item['is_optional'];
            $identity = $type.':'.$resource->id.':'.(int) $optional;
            $this->validate(! isset($rows[$identity]), "items.$index.id", 'This resource is duplicated.');
            $quantity = $resource instanceof Equipment ? CatalogReadiness::usableStock($resource) : 1;
            $this->validate($item['quantity'] <= $quantity, "items.$index.quantity", 'Quantity exceeds available stock.');
            $price = $item['addon_price'] ?? null;
            $unit = $item['addon_pricing_unit'] ?? null;
            $this->validate($optional ? (($price === null) === ($unit === null)) : $price === null && $unit === null,
                "items.$index.addon_price", 'Provide a price and unit together for a paid optional item.');
            $column = match ($type) {
                'spaces' => 'space_id',
                'services' => 'service_id',
                default => 'equipment_id',
            };
            $row = $relation->make()->forceFill([
                $column => $resource->id,
                'quantity' => $item['quantity'],
                'is_optional' => $optional,
                'addon_price' => $price,
                'addon_pricing_unit' => $unit,
                'notes' => $item['notes'] ?? null,
                'sort_order' => $item['sort_order'] ?? $index,
            ]);
            if ($package) {
                $row->duration_minutes = $item['duration_minutes'] ?? null;
            }
            $rows[$identity] = $row;
        }

        $relation->delete();
        foreach ($rows as $row) {
            $row->saveOrFail();
        }
    }

    private function composition(Model $listing): HasMany
    {
        return match (true) {
            $listing instanceof Space => $listing->spaceEquipment(),
            $listing instanceof Service => $listing->serviceEquipment(),
            $listing instanceof Package => $listing->items(),
            default => abort(404),
        };
    }

    private function dependents(ProviderProfile $profile, Model $listing): Collection
    {
        if ($listing instanceof Package) {
            return collect();
        }
        $spaces = $listing instanceof Equipment
            ? $profile->spaces()->whereHas('spaceEquipment', fn ($query) => $query->where('equipment_id', $listing->id))->orderBy('id')->get()
            : collect();
        $spaceIds = $listing instanceof Space ? [$listing->id] : $spaces->pluck('id')->all();
        $services = $profile->services()->where(function (Builder $query) use ($listing, $spaceIds): void {
            $query->whereIn('space_id', $spaceIds);
            if ($listing instanceof Equipment) {
                $query->orWhereHas('serviceEquipment', fn ($pivot) => $pivot->where('equipment_id', $listing->id));
            }
        })->orderBy('id')->get();
        $serviceIds = $listing instanceof Service ? [$listing->id] : $services->modelKeys();
        $packages = $profile->packages()->whereHas('items', function (Builder $query) use ($listing, $spaceIds, $serviceIds): void {
            $query->whereIn('space_id', $spaceIds)->orWhereIn('service_id', $serviceIds);
            if ($listing instanceof Equipment) {
                $query->orWhere('equipment_id', $listing->id);
            }
        })->orderBy('id')->get();

        return collect($spaces)->concat($services)->concat($packages);
    }

    private function validate(bool $condition, string $field, string $message): void
    {
        if (! $condition) {
            throw ValidationException::withMessages([$field => $message]);
        }
    }
}
