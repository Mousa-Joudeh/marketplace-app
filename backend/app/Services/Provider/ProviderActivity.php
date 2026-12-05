<?php

namespace App\Services\Provider;

use App\Models\BookingDelivery;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

final class ProviderActivity
{
    public const TYPES = [
        'provider.booking.accepted' => 'bookings',
        'provider.booking.rejected' => 'bookings',
        'provider.booking_delivery.created' => 'booking_deliveries',
        'provider.review.replied' => 'reviews',
    ];

    public function __construct(private ProviderReviews $reviews) {}

    public function feed(ProviderProfile $profile, array $filters): array
    {
        $bookings = $profile->bookings()->select('bookings.id')->getQuery();
        $types = isset($filters['type']) ? [$filters['type'] => self::TYPES[$filters['type']]] : self::TYPES;
        $subjects = [
            'bookings' => $bookings,
            'booking_deliveries' => BookingDelivery::query()->whereIn('booking_id', $bookings)->select('id'),
            'reviews' => $this->reviews->published($profile)->select('id'),
        ];
        $events = MarketplaceActivityEvent::query()->where('actor_id', $profile->user_id)
            ->where(function (Builder $scope) use ($types, $subjects): void {
                foreach ($types as $event => $table) {
                    $scope->orWhere(fn (Builder $query) => $query->where('event_type', $event)
                        ->where('subject_type', $table)->whereIn('subject_id', $subjects[$table]));
                }
            });
        if (isset($filters['from'])) {
            [$from, $until] = ProviderBookings::utcRange($filters);
            $events->where('occurred_at', '>=', $from)->where('occurred_at', '<', $until);
        }

        $paginator = $events->orderByDesc('occurred_at')->orderByDesc('id')
            ->cursorPaginate($filters['per_page'] ?? 25, ['id', 'event_type', 'subject_id', 'occurred_at']);
        $page = $paginator->appends($filters)->toArray();
        $page['data'] = $paginator->getCollection()->map(fn (MarketplaceActivityEvent $event): array => [
            'id' => (string) $event->id,
            'type' => $event->event_type,
            'subject_id' => (string) $event->subject_id,
            'occurred_at' => CarbonImmutable::parse($event->occurred_at, 'UTC')->toISOString(),
        ])->all();

        return $page;
    }
}
