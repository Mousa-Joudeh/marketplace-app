<?php

namespace App\Services\Provider;

use App\Models\ProviderProfile;
use App\Models\Review;
use Illuminate\Database\Eloquent\Builder;

final class ProviderReviews
{
    public function owned(ProviderProfile $profile): Builder
    {
        return Review::query()->whereIn('booking_id', $profile->bookings()->select('bookings.id')->getQuery());
    }

    public function published(ProviderProfile $profile, array $filters = []): Builder
    {
        $reviews = $this->owned($profile)->where('status', 'published')->whereBetween('rating', [1, 5]);
        if (isset($filters['rating'])) {
            $reviews->where('rating', $filters['rating']);
        }
        if (isset($filters['from'])) {
            [$from, $until] = ProviderBookings::utcRange($filters);
            $reviews->where('created_at', '>=', $from)->where('created_at', '<', $until);
        }

        return $reviews;
    }

    public function summary(Builder $reviews): array
    {
        $population = (clone $reviews)->whereBetween('rating', [1, 5]);
        $counts = [];
        for ($rating = 1; $rating <= 5; $rating++) {
            $counts[$rating] = (clone $population)->where('rating', $rating)->count();
        }

        $average = (clone $population)->avg('rating');

        return [
            'count' => array_sum($counts),
            'average_rating' => $average === null ? null : round((float) $average, 2),
            'distribution' => array_map(
                fn (int $rating, int $count): array => ['rating' => $rating, 'count' => $count],
                array_keys($counts), array_values($counts),
            ),
        ];
    }
}
