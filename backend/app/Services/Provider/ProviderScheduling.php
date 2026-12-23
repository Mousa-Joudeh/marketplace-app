<?php

namespace App\Services\Provider;

use App\Models\Availability;
use App\Models\Booking;
use App\Models\BookingItem;
use App\Models\Equipment;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use App\Services\Catalog\CatalogReadiness;
use Carbon\CarbonImmutable;
use Carbon\Exceptions\InvalidFormatException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

final class ProviderScheduling
{
    private const ZONE = 'Asia/Amman';

    private const RESOURCE_KEYS = ['spaces' => 'space_id', 'services' => 'service_id', 'packages' => 'package_id', 'equipment' => 'equipment_id'];

    public function __construct(private RecordMarketplaceActivity $activity) {}

    public function rules(ProviderProfile $profile, array $filters): LengthAwarePaginator
    {
        $query = $profile->availabilities()->where('is_active', true);
        if (isset($filters['resource_type'])) {
            $resource = ProviderCatalog::find($profile, $filters['resource_type'], $filters['resource_id']);
            $query->where(self::RESOURCE_KEYS[$resource->getTable()], $resource->id);
        }
        if (isset($filters['kind'])) {
            $query->where('kind', $filters['kind']);
        }
        if (isset($filters['from'])) {
            [$from, $until] = $this->dateWindow($filters);
            $this->boundRules($query, $from, $until);
        }

        return $query->orderBy('id')->paginate($filters['per_page'] ?? 15)->appends($filters);
    }

    public function write(User $owner, ?string $id, array $fields, bool $delete = false): Availability
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $fields, $delete): Availability {
            $query = $profile->availabilities()->where('is_active', true);
            $rule = $id === null ? $profile->availabilities()->make(['is_active' => true]) : $query->lockForUpdate()->findOrFail($id);
            $target = $this->ruleTarget($profile, $rule, $fields);
            $before = $profile->availabilities()->where('is_active', true)->get();

            if ($delete) {
                $rule->is_active = false;
            } else {
                $this->setRule($rule, $fields);
            }
            if ($rule->exists && ! $rule->isDirty()) {
                return $rule;
            }

            $rule->saveOrFail();
            $after = $before->reject(fn (Availability $old) => $old->id === $rule->id);
            if ($rule->is_active) {
                $after->push($rule);
            }
            $this->protectHours($profile, $target, $before, $after);
            $this->activity->recordProviderOperation(
                $delete ? 'availability.removed' : ($id === null ? 'availability.created' : 'availability.updated'),
                $rule,
                $owner->id,
            );

            return $rule->refresh();
        });
    }

    public function slots(ProviderProfile $profile, array $filters): array
    {
        $window = $this->dateWindow($filters);
        $root = ProviderCatalog::find($profile, $filters['resource_type'], $filters['resource_id']);

        return $this->slotsForGraph($profile, $filters, $root, $window, fn () => $this->scheduleGraph($profile, $root));
    }

    public function customerSlots(ProviderProfile $profile, array $filters, Model $root, array $graph): array
    {
        return $this->slotsForGraph($profile, $filters, $root, $this->dateWindow($filters), fn () => $graph);
    }

    private function slotsForGraph(ProviderProfile $profile, array $filters, Model $root, array $window, callable $graphForSlots): array
    {
        [$from, $until] = $window;
        $duration = $this->duration($root, $filters);
        $rules = $this->boundRules($profile->availabilities()->where('is_active', true), $from, $until)->get();
        $reservations = $this->reservations($profile, $from->utc(), $until->utc())->groupBy('key');
        $graph = $graphForSlots();
        $slots = [];

        for ($day = $from; $day->lt($until); $day = $day->addDay()) {
            $open = $this->resourceHours($graph, $rules, $day);
            $hours = $open[$this->resourceKey($root)];
            if ($hours === []) {
                continue;
            }

            if ($filters['unit'] === 'daily') {
                if ($this->canFit($graph, $hours, $open, $reservations)) {
                    $slots[] = [
                        'date' => $day->toDateString(),
                        'starts_at' => $hours[0][0]->toIso8601String(),
                        'ends_at' => $hours[count($hours) - 1][1]->toIso8601String(),
                        'intervals' => array_map($this->serializeInterval(...), $hours),
                    ];
                }

                continue;
            }

            foreach ($hours as [$opens, $closes]) {
                for ($start = $this->gridStart($opens); $start->addMinutes($duration)->lte($closes); $start = $start->addMinutes(30)) {
                    $interval = [$start, $start->addMinutes($duration)];
                    if ($this->canFit($graph, [$interval], $open, $reservations)) {
                        $slots[] = $this->serializeInterval($interval);
                    }
                }
            }
        }

        return ['timezone' => self::ZONE, 'slots' => $slots];
    }

    /** The caller holds the Provider profile lock and commits confirmation in the same transaction. */
    public function assertAvailable(ProviderProfile $profile, string $type, int $id, CarbonImmutable $startsAt, CarbonImmutable $endsAt): void
    {
        $start = $startsAt->setTimezone(self::ZONE);
        $end = $endsAt->setTimezone(self::ZONE);
        $day = $start->startOfDay();
        abort_unless($start->lt($end) && $end->lte($day->addDay()), 409, 'The requested interval is unavailable.');
        $root = ProviderCatalog::find($profile, $type, $id);
        $rules = $this->boundRules($profile->availabilities()->where('is_active', true), $day, $day->addDay())->get();
        $reservations = $this->reservations($profile, $start->utc(), $end->utc())->groupBy('key');
        $graph = $this->scheduleGraph($profile, $root);
        abort_unless($this->canFit($graph, [[$start, $end]], $this->resourceHours($graph, $rules, $day), $reservations),
            409, 'The requested interval is unavailable.');
    }

    /** The caller holds the Provider, booking and booking item locks until commit. */
    public function confirm(ProviderProfile $profile, Booking $booking, Collection $items): void
    {
        $groups = $items->groupBy('parent_booking_item_id');
        $roots = $groups->get('', collect());
        abort_unless($items->count() <= 250 && $roots->count() === 1, 409, 'The booking has incomplete item snapshots.');
        $rootItem = $roots->first();
        [$rootType, $rootId] = array_pad(explode(':', $this->itemKey($rootItem) ?? '', 2), 2, null);
        abort_unless(in_array($rootType, ['spaces', 'services', 'packages'], true), 409, 'The booking has no schedulable root.');
        $root = ProviderCatalog::query($profile, $rootType)->find($rootId);
        $this->ensureScope($profile, $root);

        $start = $booking->starts_at?->toImmutable()->setTimezone(self::ZONE);
        $end = $booking->ends_at?->toImmutable()->setTimezone(self::ZONE);
        abort_unless($start !== null && $end !== null && $start->lt($end) && $end->lte($start->startOfDay()->addDay()),
            409, 'The booking has no supported schedule.');

        $graph = $this->selectedGraph($profile, $root, $rootItem, $groups, $start, $end);
        abort_unless(count($graph) === $items->count(), 409, 'The booking has incompatible item snapshots.');
        foreach ($graph as [$resource]) {
            $limit = match (true) {
                $resource instanceof Space => $resource->capacity,
                $resource instanceof Package => $resource->max_participants,
                default => null,
            };
            abort_if($limit !== null && $booking->participant_count > $limit, 409, 'The group exceeds a resource capacity.');
        }
        $day = $start->startOfDay();
        $rules = $this->boundRules($profile->availabilities()->where('is_active', true), $day, $day->addDay())->get();
        $hours = $this->resourceHours($graph, $rules, $day);
        $unit = $rootItem->pricing_unit_snapshot;
        $daily = $unit === 'daily';
        $minutes = (int) $end->diffInRealMinutes($start, true);
        try {
            $duration = $this->duration($root, ['unit' => $unit, 'duration_minutes' => $daily ? null : $minutes]);
        } catch (ValidationException) {
            abort(409, 'The booking duration is no longer supported.');
        }

        $intervals = $daily ? $hours[$this->resourceKey($root)] : [[$start, $end]];
        abort_if($intervals === [], 409, 'The requested interval is unavailable.');
        if ($daily) {
            abort_unless($start->equalTo($intervals[0][0]) && $end->equalTo($intervals[array_key_last($intervals)][1]),
                409, 'The requested daily hours have changed.');
        } else {
            abort_unless($start->equalTo($this->gridStart($start)) && $minutes % 30 === 0
                && $start->addMinutes($duration)->equalTo($end), 409, 'The booking is off the supported slot grid.');
        }

        $reservations = $this->reservations($profile, $start->utc(), $end->utc())->groupBy('key');
        abort_unless($this->canFit($graph, $intervals, $hours, $reservations), 409, 'The requested interval is unavailable.');

        $deadline = null;
        foreach ($graph as [$resource, $componentDuration, , $item]) {
            $windows = $this->componentWindows($intervals, $componentDuration);
            $first = $windows[0][0];
            $last = $windows[array_key_last($windows)][1];
            abort_if(($item->starts_at && ! $item->starts_at->equalTo($first)) || ($item->ends_at && ! $item->ends_at->equalTo($last)),
                409, 'An item schedule no longer matches the booking.');
            $item->forceFill([
                'starts_at' => $first->utc(),
                'ends_at' => $last->utc(),
                'details_snapshot' => array_replace($item->details_snapshot ?? [], [
                    'reservation_intervals' => array_map(
                        fn (array $window) => $this->serializeInterval([$window[0]->utc(), $window[1]->utc()]),
                        $windows,
                    ),
                ]),
            ])->saveOrFail();

            if ($resource->delivery_turnaround_days !== null) {
                $candidate = $last->addDays($resource->delivery_turnaround_days);
                $deadline = $deadline === null ? $candidate : max($candidate, $deadline);
            }
        }
        $booking->delivery_due_at ??= $deadline?->utc();
    }

    private function selectedGraph(
        ProviderProfile $profile,
        Model $resource,
        BookingItem $item,
        Collection $groups,
        CarbonImmutable $start,
        CarbonImmutable $end,
        ?int $duration = null,
    ): array {
        abort_unless($item->quantity > 0 && ($resource instanceof Equipment || $item->quantity === 1),
            409, 'An item has an invalid quantity.');
        $children = $groups->get($item->id, collect())->values();
        $take = function (string $key, int $quantity, ?int $minutes, bool $allowLowerQuantity = false) use ($children, $start, $end): ?BookingItem {
            $finish = $minutes === null ? $end : $start->addMinutes($minutes);
            $matching = $children->filter(fn (BookingItem $child) => $this->itemKey($child) === $key
                && ($allowLowerQuantity ? $child->quantity > 0 && $child->quantity <= $quantity : $child->quantity === $quantity));
            $index = $matching->search(fn (BookingItem $child) => $child->ends_at?->equalTo($finish) === true);
            if ($index === false) {
                $index = $matching->search(fn (BookingItem $child) => $child->ends_at === null);
            }

            return $index === false ? null : $children->pull($index);
        };
        $graph = [[$resource, $duration, $item->quantity, $item]];
        $links = match (true) {
            $resource instanceof Package => $resource->items()->with(['space', 'service', 'equipment'])->orderBy('is_optional')->orderBy('id')->limit(51)->get(),
            $resource instanceof Service => $resource->serviceEquipment()->with('equipment')->orderBy('is_optional')->orderBy('id')->limit(51)->get(),
            $resource instanceof Space => $resource->spaceEquipment()->with('equipment')->orderBy('is_optional')->orderBy('id')->limit(51)->get(),
            default => collect(),
        };
        abort_if($links->count() > 50 || ($resource instanceof Package && $links->isEmpty()), 409, 'The resource composition is incompatible.');

        if ($resource instanceof Service && $resource->space_id !== null) {
            $space = $resource->space;
            $this->ensureScope($profile, $space);
            $key = $this->resourceKey($space);
            $child = $take($key, 1, $duration);
            abort_unless($child !== null, 409, 'The linked Space is missing from the booking.');
            array_push($graph, ...$this->selectedGraph($profile, $space, $child, $groups, $start, $end, $duration));
        }

        foreach ($links as $link) {
            $key = $resource instanceof Package ? $this->itemKey($link, component: true) : 'equipment:'.$link->equipment_id;
            abort_if($key === null, 409, 'A catalog component has incompatible resource references.');
            $componentDuration = $link->duration_minutes ?? $duration;
            $child = $take($key, $link->quantity, $componentDuration, $link->is_optional && $link->equipment_id !== null);
            if ($link->is_optional && $child === null) {
                continue;
            }
            abort_unless($child !== null, 409, 'The stored selection no longer matches the resource composition.');
            $component = $resource instanceof Package ? ($link->space ?? $link->service ?? $link->equipment) : $link->equipment;
            $this->ensureScope($profile, $component);
            array_push($graph, ...$this->selectedGraph($profile, $component, $child, $groups, $start, $end, $componentDuration));
        }

        abort_unless($children->isEmpty(), 409, 'The booking includes an unsupported selection.');

        return $graph;
    }

    private function componentWindows(array $intervals, ?int $duration): array
    {
        $start = $intervals[0][0];

        return $duration === null ? $intervals : [[$start, $start->addMinutes($duration)]];
    }

    /** The caller must hold the booking lock until the transition commits. */
    public function assertElapsedReservations(Booking $booking): void
    {
        $now = CarbonImmutable::now('UTC');
        $error = 'Completion requires known reservation intervals that have ended.';
        abort_if($this->reservation(null, $booking->starts_at, $booking->ends_at, 1, $now, null) !== null, 409, $error);

        $items = $booking->items()->orderBy('id')->limit(251)->lockForUpdate()->get();
        abort_if($items->count() > 250, 409, $error);
        foreach ($items as $item) {
            // Both the persisted bounds and any more specific reservation snapshot must have elapsed.
            $persisted = $this->reservation(null, $item->starts_at ?? $booking->starts_at,
                $item->ends_at ?? $booking->ends_at, $item->quantity, $now, null);
            abort_if($persisted !== null || $this->itemReservations($item, $booking, null, $now, null, strict: true) !== [], 409, $error);
        }
    }

    public function protectArchive(ProviderProfile $profile, Model $resource): void
    {
        $key = $this->resourceKey($resource);
        $reservations = $this->reservations($profile, CarbonImmutable::now('UTC'), null);
        abort_if($reservations->contains(fn ($entry) => $entry['key'] === $key || $entry['key'] === null),
            409, 'A future confirmed reservation may depend on this resource.');
    }

    public function protectEquipmentStock(ProviderProfile $profile, Equipment $equipment): void
    {
        $now = CarbonImmutable::now('UTC');
        $key = $this->resourceKey($equipment);
        $reservations = $this->reservations($profile, $now, null);
        abort_if($reservations->contains(fn ($entry) => $entry['key'] === null || ($entry['key'] === $key && $entry['start'] === null)),
            409, 'Confirmed reservations lack the information needed to reduce stock.');
        $equipmentReservations = $reservations->where('key', $key)->all();
        abort_if($this->peak($equipmentReservations, $now, null) > CatalogReadiness::usableStock($equipment),
            409, 'The stock reduction would affect a confirmed reservation.');
    }

    private function ruleTarget(ProviderProfile $profile, Availability $rule, array $fields): ?Model
    {
        if (isset($fields['resource_type'])) {
            $target = ProviderCatalog::find($profile, $fields['resource_type'], $fields['resource_id']);
            $rule->{self::RESOURCE_KEYS[$target->getTable()]} = $target->id;

            return $target;
        }
        foreach (array_slice(self::RESOURCE_KEYS, 0, 3) as $type => $key) {
            if ($rule->{$key} !== null) {
                return ProviderCatalog::find($profile, $type, $rule->{$key});
            }
        }

        return null;
    }

    private function setRule(Availability $rule, array $fields): void
    {
        $kind = $fields['kind'] ?? $rule->kind;
        $weekly = ['day_of_week', 'start_time', 'end_time', 'effective_from', 'effective_until'];
        $dated = ['starts_at', 'ends_at'];
        $unused = $kind === 'weekly_open' ? $dated : $weekly;
        foreach ($unused as $field) {
            $this->validate(! isset($fields[$field]), $field, 'This field is unavailable for the rule kind.');
            $rule->{$field} = null;
        }
        foreach ($dated as $field) {
            if (isset($fields[$field])) {
                $fields[$field] = CarbonImmutable::parse($fields[$field])->utc();
            }
        }
        $rule->fill($fields);

        if ($kind === 'weekly_open') {
            $this->validate($rule->day_of_week !== null, 'day_of_week', 'Select a weekday.');
            $this->validate($rule->start_time !== null && $rule->end_time !== null
                && substr($rule->start_time, 0, 5) < substr($rule->end_time, 0, 5), 'end_time', 'Hours must end after they start on the same day.');
            $this->validate($rule->effective_from === null || $rule->effective_until === null || $rule->effective_until->gte($rule->effective_from),
                'effective_until', 'The effective end must be on or after the start.');

            return;
        }

        $this->validate($rule->starts_at !== null && $rule->ends_at !== null && $rule->ends_at->gt($rule->starts_at)
            && $rule->ends_at->lte($rule->starts_at->copy()->addDays(31)), 'ends_at', 'Use a positive window of at most 31 days.');
    }

    private function dateWindow(array $filters): array
    {
        $from = CarbonImmutable::parse($filters['from'], self::ZONE)->startOfDay();
        $until = CarbonImmutable::parse($filters['until'], self::ZONE)->addDay()->startOfDay();
        $this->validate($until->lte($from->addDays(31)), 'until', 'Request at most 31 calendar days.');

        return [$from, $until];
    }

    private function boundRules(HasMany $rules, CarbonImmutable $from, CarbonImmutable $until): HasMany
    {
        return $rules->where(function (Builder $query) use ($from, $until): void {
            $query->where(function (Builder $weekly) use ($from, $until): void {
                $weekly->where('kind', 'weekly_open')
                    ->where(fn ($rule) => $rule->whereNull('effective_from')->orWhere('effective_from', '<', $until->toDateString()))
                    ->where(fn ($rule) => $rule->whereNull('effective_until')->orWhere('effective_until', '>=', $from->toDateString()));
            })->orWhere(function (Builder $dated) use ($from, $until): void {
                $dated->whereIn('kind', ['blocked', 'extra_open'])
                    ->where('starts_at', '<', $until->utc())->where('ends_at', '>', $from->utc());
            });
        });
    }

    private function duration(Model $root, array $filters): int
    {
        $unit = $filters['unit'];
        $supported = match (true) {
            $root instanceof Space => ($unit === 'hourly' && $root->hourly_rate > 0) || ($unit === 'daily' && $root->daily_rate > 0),
            $root instanceof Service => ! $root->is_addon_only && $unit === $root->pricing_unit,
            default => $unit === 'fixed',
        };
        $this->validate($supported, 'unit', 'The resource does not support this booking unit.');
        if ($unit === 'daily') {
            return 0;
        }

        $configured = match (true) {
            $root instanceof Service => $root->estimated_duration_minutes,
            $root instanceof Package => $root->session_duration_minutes,
            default => null,
        };
        $configured = $configured === null ? null : (int) (ceil($configured / 30) * 30);
        $duration = $filters['duration_minutes'] ?? $configured;
        $this->validate($duration > 0 && ($unit !== 'fixed' || $configured === null || $duration == $configured)
            && $this->durationFits($root, (int) $duration), 'duration_minutes', 'Supply a duration compatible with this resource.');

        return (int) $duration;
    }

    private function scheduleGraph(ProviderProfile $profile, Model $root): array
    {
        $graph = [[$root, null, 1]];
        if ($root instanceof Package) {
            $items = $root->items()->where('is_optional', false)->with(['space', 'service', 'equipment'])->limit(51)->get();
            abort_if($items->isEmpty() || $items->count() > 50, 409, 'The package has invalid composition.');
            foreach ($items as $item) {
                abort_unless(count(array_filter([$item->space_id, $item->service_id, $item->equipment_id])) === 1, 409);
                $child = $item->space ?? $item->service ?? $item->equipment;
                $this->ensureScope($profile, $child);
                abort_unless($item->quantity > 0 && ($child instanceof Equipment || $item->quantity === 1), 409);
                $graph[] = [$child, $item->duration_minutes, $item->quantity];
            }
        }

        $spaces = [];
        foreach ($graph as [$resource, $duration]) {
            $space = $resource;
            if ($resource instanceof Service) {
                $this->appendEquipment($profile, $graph, $resource->serviceEquipment(), $duration);
                $space = $resource->space;
                if ($resource->space_id !== null) {
                    $this->ensureScope($profile, $space);
                    $graph[] = [$space, $duration, 1];
                }
            }
            if ($space instanceof Space) {
                $known = $spaces[$space->id] ?? null;
                if ($known === null || ($known[1] !== null && ($duration === null || $duration > $known[1]))) {
                    $spaces[$space->id] = [$space, $duration];
                }
            }
        }
        foreach ($spaces as [$space, $duration]) {
            $this->appendEquipment($profile, $graph, $space->spaceEquipment(), $duration);
        }

        return $graph;
    }

    private function appendEquipment(ProviderProfile $profile, array &$graph, HasMany $relation, ?int $duration): void
    {
        $items = $relation->where('is_optional', false)->with('equipment')->limit(51)->get();
        abort_if($items->count() > 50, 409, 'The equipment composition exceeds the supported size.');
        foreach ($items as $item) {
            $this->ensureScope($profile, $item->equipment);
            abort_unless($item->quantity > 0, 409);
            $graph[] = [$item->equipment, $duration, $item->quantity];
        }
    }

    private function ensureScope(ProviderProfile $profile, ?Model $resource): void
    {
        abort_unless($resource && (int) $resource->provider_profile_id === (int) $profile->id, 409, 'A scheduling resource is unavailable.');
    }

    private function resourceHours(array $graph, Collection $rules, CarbonImmutable $day): array
    {
        $open = [];
        foreach ($graph as [$resource]) {
            if (! $resource instanceof Equipment) {
                $open[$this->resourceKey($resource)] ??= $this->hours($rules, $resource, $day);
            }
        }

        return $open;
    }

    private function canFit(array $graph, array $intervals, array $hours, Collection $reservations): bool
    {
        $start = $intervals[0][0];
        $finish = $intervals[count($intervals) - 1][1];
        $now = CarbonImmutable::now('UTC');
        $equipment = [];
        $exclusive = [];

        foreach ($graph as [$resource, $duration, $quantity]) {
            $key = $this->resourceKey($resource);
            $end = $duration === null ? $finish : $start->addMinutes($duration);
            if ($end->gt($finish) || $start->lt($now->addHours((int) ($resource->booking_lead_time_hours ?? 0)))
                || ($resource->bookable_from && $start->lt($resource->bookable_from))
                || ($resource->bookable_until && $end->gt($resource->bookable_until))) {
                return false;
            }
            $windows = $this->componentWindows($intervals, $duration);
            if ($resource instanceof Equipment) {
                $equipment[$key]['stock'] = CatalogReadiness::usableStock($resource);
                foreach ($windows as [$a, $b]) {
                    $equipment[$key]['demand'][] = ['start' => $a, 'end' => $b, 'quantity' => $quantity];
                }

                continue;
            }

            if (isset($exclusive[$key])) {
                return false;
            }
            $exclusive[$key] = true;

            $minutes = array_sum(array_map(fn ($window) => $window[1]->diffInRealMinutes($window[0], true), $windows));
            if (! $this->durationFits($resource, (int) $minutes)) {
                return false;
            }
            $existing = $this->resourceReservations($reservations, $key);
            foreach ($windows as [$a, $b]) {
                if (! $this->covers($hours[$key], $a, $b) || $existing->contains(fn ($entry) => $entry['start'] === null
                    || ($entry['start']->lt($b) && $entry['end']->gt($a)))) {
                    return false;
                }
            }
        }

        foreach ($equipment as $key => $request) {
            $existing = $this->resourceReservations($reservations, $key);
            if ($existing->contains(fn ($entry) => $entry['start'] === null)
                || $this->peak([...$request['demand'], ...$existing->all()], $start, $finish) > $request['stock']) {
                return false;
            }
        }

        return true;
    }

    private function resourceReservations(Collection $byResource, string $key): Collection
    {
        return $byResource->get($key, collect())->concat($byResource->get('', []));
    }

    private function durationFits(Model $resource, int $minutes): bool
    {
        return ($resource->min_booking_minutes === null || $minutes >= $resource->min_booking_minutes)
            && ($resource->max_booking_minutes === null || $minutes <= $resource->max_booking_minutes);
    }

    private function reservations(ProviderProfile $profile, CarbonImmutable $from, ?CarbonImmutable $until): Collection
    {
        $query = $profile->bookings()->where('status', 'confirmed')->with('items');
        $overlap = function (Builder $query) use ($from, $until): void {
            $query->where(fn ($bound) => $bound->whereNull('ends_at')->orWhere('ends_at', '>', $from));
            if ($until !== null) {
                $query->where(fn ($bound) => $bound->whereNull('starts_at')->orWhere('starts_at', '<', $until));
            }
        };
        $query->where(fn (Builder $booking) => $booking->where($overlap)->orWhereHas('items', $overlap));

        return $query->get()->flatMap(function (Booking $booking) use ($from, $until): array {
            if ($booking->items->isEmpty()) {
                $entry = $this->reservation(null, $booking->starts_at, $booking->ends_at, 1, $from, $until);

                return $entry === null ? [] : [$entry];
            }
            $componentParents = $booking->items->pluck('parent_booking_item_id')->filter()->flip();
            $entries = [];
            foreach ($booking->items as $item) {
                $key = $item->package_id !== null && ! $componentParents->has($item->id) ? null : $this->itemKey($item);
                array_push($entries, ...$this->itemReservations($item, $booking, $key, $from, $until));
            }

            return $entries;
        });
    }

    private function itemReservations(BookingItem $item, Booking $booking, ?string $key, CarbonImmutable $from, ?CarbonImmutable $until, bool $strict = false): array
    {
        $windows = $item->details_snapshot['reservation_intervals'] ?? null;
        if ($windows === null) {
            $entry = $this->reservation($key, $item->starts_at ?? $booking->starts_at, $item->ends_at ?? $booking->ends_at,
                $item->quantity, $from, $until);

            return $entry === null ? [] : [$entry];
        }

        $entries = [];
        if (is_array($windows) && $windows !== []) {
            try {
                foreach ($windows as $window) {
                    $start = $window['starts_at'] ?? null;
                    $end = $window['ends_at'] ?? null;
                    if (! is_string($start) || ! is_string($end) || $start === '' || $end === ''
                        || ($strict && (! $this->absoluteReservationInstant($start) || ! $this->absoluteReservationInstant($end)))) {
                        return [$this->reservation($key, null, null, $item->quantity, $from, $until)];
                    }
                    $entry = $this->reservation($key, CarbonImmutable::parse($start, 'UTC'), CarbonImmutable::parse($end, 'UTC'),
                        $item->quantity, $from, $until);
                    if ($entry !== null) {
                        $entries[] = $entry;
                    }
                }

                return $entries;
            } catch (InvalidFormatException) {
                // An invalid snapshot must fail closed for the affected resource.
            }
        }

        return [$this->reservation($key, null, null, $item->quantity, $from, $until)];
    }

    private function absoluteReservationInstant(string $value): bool
    {
        if (! preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|[+-][0-9]{2}:[0-9]{2})?\z/', $value)) {
            return false;
        }

        $parsed = date_parse($value);

        return $parsed['warning_count'] === 0 && $parsed['error_count'] === 0;
    }

    private function reservation(?string $key, mixed $start, mixed $end, int $quantity, CarbonImmutable $from, ?CarbonImmutable $until): ?array
    {
        if ($start === null || $end === null || $end->lte($start) || $quantity < 1) {
            return ['key' => $key, 'start' => null, 'end' => null, 'quantity' => $quantity];
        }
        if ($end->lte($from) || ($until !== null && $start->gte($until))) {
            return null;
        }

        return ['key' => $key, 'start' => $start->toImmutable(), 'end' => $end->toImmutable(), 'quantity' => $quantity];
    }

    private function itemReferences(Model $item): array
    {
        return array_filter($item->only(array_values(self::RESOURCE_KEYS)), fn ($id) => $id !== null);
    }

    private function itemKey(Model $item, bool $component = false): ?string
    {
        $references = $this->itemReferences($item);
        if ($component) {
            unset($references['package_id']);
        }
        if (count($references) !== 1) {
            return null;
        }
        $type = array_search(array_key_first($references), self::RESOURCE_KEYS, true);

        return $type.':'.reset($references);
    }

    private function resourceKey(Model $resource): string
    {
        return $resource->getTable().':'.$resource->id;
    }

    private function peak(array $entries, CarbonImmutable $start, ?CarbonImmutable $finish): int
    {
        $deltas = [];
        foreach ($entries as $row) {
            $a = max($start, $row['start']);
            $b = $finish === null ? $row['end'] : min($finish, $row['end']);
            if ($a->lt($b)) {
                $begin = $a->getTimestamp();
                $end = $b->getTimestamp();
                $deltas[$begin] = ($deltas[$begin] ?? 0) + $row['quantity'];
                $deltas[$end] = ($deltas[$end] ?? 0) - $row['quantity'];
            }
        }
        ksort($deltas, SORT_NUMERIC);
        $running = $peak = 0;
        foreach ($deltas as $delta) {
            $running += $delta;
            $peak = max($peak, $running);
        }

        return $peak;
    }

    private function protectHours(ProviderProfile $profile, ?Model $target, Collection $before, Collection $after): void
    {
        $resources = [];
        $key = $target === null ? null : $this->resourceKey($target);
        foreach ($this->reservations($profile, CarbonImmutable::now('UTC'), null) as $entry) {
            abort_if($entry['key'] === null, 409, 'A confirmed reservation has no scheduling resource.');
            if (str_starts_with($entry['key'], 'equipment:') || ($key !== null && $entry['key'] !== $key)) {
                continue;
            }
            abort_if($entry['start'] === null, 409, 'A confirmed reservation has no complete schedule.');
            [$type, $id] = explode(':', $entry['key']);
            if (! array_key_exists($entry['key'], $resources)) {
                $resources[$entry['key']] = ProviderCatalog::query($profile, $type)->withTrashed()->find($id);
            }
            $resource = $resources[$entry['key']];
            abort_unless($resource, 409, 'A confirmed reservation has an unavailable resource.');
            $start = max($entry['start']->setTimezone(self::ZONE), CarbonImmutable::now(self::ZONE));
            $finish = $entry['end']->setTimezone(self::ZONE);
            abort_if($finish->gt($start->addDays(31)), 409, 'A confirmed reservation exceeds the supported scheduling window.');
            for ($day = $start->startOfDay(); $day->lt($finish); $day = $day->addDay()) {
                $a = max($start, $day);
                $b = min($finish, $day->addDay());
                foreach ($this->hours($before, $resource, $day) as [$opens, $closes]) {
                    $usedStart = max($a, $opens);
                    $usedEnd = min($b, $closes);
                    abort_if($usedStart->lt($usedEnd) && ! $this->covers($this->hours($after, $resource, $day), $usedStart, $usedEnd),
                        409, 'This change would reduce hours used by a confirmed reservation.');
                }
            }
        }
    }

    private function hours(Collection $rules, Model $resource, CarbonImmutable $day): array
    {
        $weekly = $override = $extra = $blocked = [];
        $dayEnd = $day->addDay();
        $date = $day->toDateString();
        $key = self::RESOURCE_KEYS[$resource->getTable()];
        foreach ($rules as $rule) {
            $ids = array_filter([$rule->space_id, $rule->service_id, $rule->package_id], fn ($value) => $value !== null);
            if (count($ids) > 1 || ($ids !== [] && (int) $rule->{$key} !== (int) $resource->id)) {
                continue;
            }
            if ($rule->kind === 'weekly_open') {
                if ($rule->day_of_week !== $day->dayOfWeekIso || $rule->start_time === null || $rule->end_time === null
                    || ($rule->effective_from !== null && $rule->effective_from->toDateString() > $date)
                    || ($rule->effective_until !== null && $rule->effective_until->toDateString() < $date)) {
                    continue;
                }
                $window = [$day->setTimeFromTimeString($rule->start_time), $day->setTimeFromTimeString($rule->end_time)];
                if ($window[0]->lt($window[1])) {
                    if ($ids === []) {
                        $weekly[] = $window;
                    } else {
                        $override[] = $window;
                    }
                }

                continue;
            }
            if ($rule->starts_at === null || $rule->ends_at === null) {
                continue;
            }
            $start = max($day, $rule->starts_at->toImmutable()->setTimezone(self::ZONE));
            $end = min($dayEnd, $rule->ends_at->toImmutable()->setTimezone(self::ZONE));
            if ($start->lt($end)) {
                if ($rule->kind === 'extra_open') {
                    $extra[] = [$start, $end];
                } elseif ($rule->kind === 'blocked') {
                    $blocked[] = [$start, $end];
                }
            }
        }

        $open = $this->merge([...($override ?: $weekly), ...$extra]);
        foreach ($blocked as [$start, $end]) {
            $remaining = [];
            foreach ($open as [$a, $b]) {
                if ($b->lte($start) || $a->gte($end)) {
                    $remaining[] = [$a, $b];

                    continue;
                }
                if ($a->lt($start)) {
                    $remaining[] = [$a, $start];
                }
                if ($b->gt($end)) {
                    $remaining[] = [$end, $b];
                }
            }
            $open = $remaining;
        }

        return $open;
    }

    private function merge(array $windows): array
    {
        usort($windows, fn ($a, $b) => $a[0] <=> $b[0]);
        $merged = [];
        foreach ($windows as [$start, $end]) {
            $last = array_key_last($merged);
            if ($last !== null && $start->lte($merged[$last][1])) {
                $merged[$last][1] = max($end, $merged[$last][1]);
            } else {
                $merged[] = [$start, $end];
            }
        }

        return $merged;
    }

    private function covers(array $windows, CarbonImmutable $start, CarbonImmutable $end): bool
    {
        foreach ($windows as [$opens, $closes]) {
            if ($opens->lte($start) && $closes->gte($end)) {
                return true;
            }
        }

        return false;
    }

    private function gridStart(CarbonImmutable $start): CarbonImmutable
    {
        $hour = $start->startOfHour();
        $minutes = $start->diffInSeconds($hour, true) / 60;

        return $hour->addMinutes((int) ceil($minutes / 30) * 30);
    }

    private function serializeInterval(array $interval): array
    {
        return ['starts_at' => $interval[0]->toIso8601String(), 'ends_at' => $interval[1]->toIso8601String()];
    }

    private function validate(bool $condition, string $field, string $message): void
    {
        if (! $condition) {
            throw ValidationException::withMessages([$field => $message]);
        }
    }
}
