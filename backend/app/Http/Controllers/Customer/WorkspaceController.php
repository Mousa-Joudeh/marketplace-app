<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\FavoriteRequest;
use App\Http\Resources\Customer\MarketplaceListingResource;
use App\Models\BookingDelivery;
use App\Models\FavoriteItem;
use App\Models\MarketplaceActivityEvent;
use App\Services\Catalog\PublicCatalog;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class WorkspaceController
{
    private const EVENTS = [
        'provider.booking.accepted' => 'booking.confirmed',
        'provider.booking.rejected' => 'booking.rejected',
        'provider.booking_delivery.created' => 'delivery.created',
        'customer.booking.withdraw' => 'booking.withdrawn',
        'customer.booking.request_cancellation' => 'booking.cancellation_requested',
        'admin.booking.cancelled' => 'booking.cancelled',
        'admin.booking.cancellation_rejected' => 'booking.cancellation_rejected',
        'customer.booking.complete' => 'booking.completed',
    ];

    public function favorites(Request $request, PublicCatalog $catalog): JsonResponse
    {
        $filters = BookingController::filters($request, [
            'type' => ['sometimes', 'string', Rule::in(array_keys(FavoriteRequest::TARGETS))],
            'search' => ['sometimes', 'required', 'string', 'max:120'],
            'sort' => ['sometimes', 'string', Rule::in(['custom', 'newest', 'oldest', 'title', '-title'])],
        ]);
        $targets = isset($filters['type'])
            ? [$filters['type'] => FavoriteRequest::TARGETS[$filters['type']]]
            : FavoriteRequest::TARGETS;
        $pattern = isset($filters['search']) ? PublicCatalog::literalSearch($filters['search']) : null;
        $query = FavoriteItem::query()->whereIn('favorite_id', $request->user()->favorite()->select('id')->getQuery());
        $query->where(function (Builder $matches) use ($targets, $catalog, $pattern): void {
            foreach ($targets as $type => $column) {
                $matches->orWhere(function (Builder $target) use ($catalog, $column, $type, $pattern): void {
                    $this->target($target, $column);
                    if ($pattern !== null) {
                        $target->whereIn($column, $catalog->eligible($type)->select('id')->whereLike('title', $pattern));
                    }
                });
            }
        });

        $this->sortFavorites($query, $catalog, $targets, $filters['sort'] ?? 'custom');
        $page = $query->paginate($filters['per_page'] ?? 20)->withQueryString();
        $cards = $this->favoriteCards($page->getCollection(), $catalog, $targets, $request);

        return BookingController::privateJson($page->through(function (FavoriteItem $item) use ($cards): array {
            foreach (FavoriteRequest::TARGETS as $type => $column) {
                if ($item->{$column} !== null) {
                    return $this->favoriteData($item, $type, $cards[$type][$item->{$column}] ?? null);
                }
            }

            throw new \LogicException('A favorite must have one target.');
        }));
    }

    private function sortFavorites(Builder $query, PublicCatalog $catalog, array $targets, string $sort): void
    {
        if ($sort === 'custom') {
            $query->orderBy('sort_order');
        } elseif ($sort === 'title' || $sort === '-title') {
            if ($sort === 'title') {
                // Every eligible listing has the same status. Sort its non-null value ahead of unavailable rows.
                $query->orderByDesc($this->favoriteListingField($catalog, $targets, 'status'));
            }
            $query->orderBy($this->favoriteListingField($catalog, $targets, 'title'), $sort === 'title' ? 'asc' : 'desc');
        }

        $direction = $sort === 'oldest' ? 'asc' : 'desc';
        $query->orderBy('created_at', $direction)->orderBy('id', $direction);
    }

    private function favoriteListingField(PublicCatalog $catalog, array $targets, string $field): QueryBuilder
    {
        $queries = [];
        foreach ($targets as $type => $column) {
            $queries[] = $catalog->eligible($type)->select($field)
                ->whereColumn($type.'.id', 'favorite_items.'.$column)->toBase();
        }

        $query = array_shift($queries);
        foreach ($queries as $listing) {
            $query->unionAll($listing);
        }

        return $query;
    }

    private function favoriteCards(Collection $items, PublicCatalog $catalog, array $targets, Request $request): array
    {
        $cards = [];
        foreach ($targets as $type => $column) {
            $ids = $items->pluck($column)->filter()->all();
            if ($ids !== []) {
                $listings = $catalog->withPresentation($catalog->search($type, [])->whereKey($ids)->reorder())->get();
                $catalog->loadListImages($listings, 1);
                $cards[$type] = $listings->mapWithKeys(fn ($listing) => [
                        $listing->id => (new MarketplaceListingResource($listing))->resolve($request),
                    ])->all();
            }
        }

        return $cards;
    }

    public function saveFavorite(FavoriteRequest $request, PublicCatalog $catalog, string $type, string $listing): JsonResponse
    {
        [$data, $created] = DB::transaction(function () use ($request, $catalog, $type, $listing): array {
            $user = BookingController::lockCustomer($request);
            $target = $catalog->eligible($type)->sharedLock()->findOrFail($listing, ['id', 'slug', 'title']);
            $items = $user->favorite()->firstOrCreate()->items();
            $column = FavoriteRequest::TARGETS[$type];
            $item = $this->uniqueItem($items, $column, $listing);
            $created = $item === null;

            $item ??= $items->make()->forceFill([$column => $target->id]);
            $item->fill($request->validated());
            if ($created || $item->isDirty()) {
                $item->saveOrFail();
            }
            return [$this->favoriteData($item, $type, $target->only(['slug', 'title'])), $created];
        }, 3);

        return BookingController::privateJson(['data' => $data], $created ? 201 : 200);
    }

    public function removeFavorite(Request $request, string $type, string $listing): Response
    {
        BookingController::validateFields($request->all(), []);
        DB::transaction(function () use ($request, $type, $listing): void {
            $items = BookingController::lockCustomer($request)->favorite()->first()?->items();
            if ($items !== null) {
                $this->uniqueItem($items, FavoriteRequest::TARGETS[$type], $listing)?->delete();
            }
        }, 3);

        return response()->noContent();
    }

    public function activity(Request $request): JsonResponse
    {
        $filters = BookingController::filters($request, [
            'type' => ['sometimes', Rule::in(array_values(self::EVENTS))],
        ]);
        $bookings = $request->user()->bookings()->select('bookings.id')->getQuery();
        $deliveries = BookingDelivery::query()->whereIn('booking_id', clone $bookings)->select('id');
        $events = MarketplaceActivityEvent::query()
            ->where(function (Builder $query) use ($bookings, $deliveries): void {
                $query->where(fn (Builder $booking) => $booking->where('subject_type', 'bookings')
                    ->whereIn('event_type', array_keys(array_diff_key(self::EVENTS, ['provider.booking_delivery.created' => true])))
                    ->whereIn('subject_id', $bookings))
                    ->orWhere(fn (Builder $delivery) => $delivery->where('subject_type', 'booking_deliveries')
                        ->where('event_type', 'provider.booking_delivery.created')->whereIn('subject_id', $deliveries));
            });
        if (isset($filters['type'])) {
            $events->where('event_type', array_search($filters['type'], self::EVENTS, true));
        }
        $page = $events->orderByDesc('occurred_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString();
        $deliveryBookings = BookingDelivery::query()->whereIn('booking_id', clone $bookings)
            ->whereKey($page->getCollection()->where('subject_type', 'booking_deliveries')->pluck('subject_id')->all())
            ->pluck('booking_id', 'id');

        return BookingController::privateJson($page->through(fn ($event) => [
            'id' => (string) $event->id,
            'type' => self::EVENTS[$event->event_type],
            'occurred_at' => CarbonImmutable::parse($event->occurred_at, 'UTC')->toISOString(),
            'booking_id' => $event->subject_type === 'bookings'
                ? (string) $event->subject_id
                : (string) $deliveryBookings->get($event->subject_id),
            'delivery_id' => $event->subject_type === 'booking_deliveries' ? (string) $event->subject_id : null,
        ])->toArray() + ['coverage' => 'recorded_booking_events']);
    }

    private function target(Builder $query, string $column): Builder
    {
        return $query->whereNotNull($column)->whereNull(array_values(array_diff(FavoriteRequest::TARGETS, [$column])));
    }

    private function uniqueItem(HasMany $items, string $column, string $listing): ?FavoriteItem
    {
        $item = $items->where($column, $listing)->first();
        if ($item !== null) {
            foreach (array_diff(FavoriteRequest::TARGETS, [$column]) as $other) {
                abort_if($item->{$other} !== null, 409, 'This favorite has an invalid saved target.');
            }
        }

        return $item;
    }

    private function favoriteData(FavoriteItem $item, string $type, ?array $listing): array
    {
        return [
            'type' => $type, 'listing_id' => (string) $item->{FavoriteRequest::TARGETS[$type]},
            'notes' => $item->notes, 'sort_order' => $item->sort_order,
            'available' => $listing !== null, 'listing' => $listing,
        ];
    }
}
