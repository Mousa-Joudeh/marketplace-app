<?php

namespace App\Actions\Provider;

use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\User;
use App\Services\Provider\ProviderBookingActivity;
use App\Services\Provider\ProviderBookings;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderReviews;
use Carbon\CarbonImmutable;

final class ReplyToProviderReview
{
    public function __construct(private ProviderReviews $reviews, private ProviderBookingActivity $activity) {}

    public function execute(User $owner, string $id, string $reply): Review
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $reply): Review {
            $review = $this->reviews->owned($profile)->findOrFail($id);
            $booking = ProviderBookings::find($profile, (string) $review->booking_id, lock: true);
            $review = $booking->review()->lockForUpdate()->findOrFail($id);
            abort_unless($review->status === 'published' && $review->provider_reply === null
                && $review->provider_replied_at === null, 409, 'This review cannot receive a reply.');

            $review->forceFill(['provider_reply' => $reply, 'provider_replied_at' => CarbonImmutable::now('UTC')])->saveOrFail();
            $this->activity->record('review.replied', $review, $owner->id);

            return $review;
        });
    }
}
