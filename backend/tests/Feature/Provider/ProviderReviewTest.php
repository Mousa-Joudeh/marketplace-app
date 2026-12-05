<?php

namespace Tests\Feature\Provider;

use App\Models\Booking;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use RuntimeException;
use Tests\TestCase;

final class ProviderReviewTest extends TestCase
{
    use DatabaseTransactions;

    public function test_reviews_and_replies_respect_ownership_moderation_and_anonymity(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        [, $foreignProfile] = ProviderCatalogTest::provider();
        $published = self::review($profile);
        $hidden = self::review($profile, 'hidden');
        $foreign = self::review($foreignProfile);
        $deleted = self::review($profile);
        $deleted->delete();
        $base = '/api/provider/reviews';

        $this->actingAs($owner, 'web')->getJson($base.'?rating=5&sort=-rating')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', (string) $published->id)->assertJsonPath('data.0.is_anonymous', true)
            ->assertJsonMissingPath('data.0.review_media')->assertJsonMissingPath('data.0.customer_id');
        $this->getJson($base.'/summary?rating=5')->assertOk()->assertJsonPath('data.count', 1)
            ->assertJsonPath('data.average_rating', 5)->assertJsonPath('data.distribution.4.count', 1);
        $this->getJson($base.'?rating=8')->assertUnprocessable();
        $this->postJson($base.'/'.$foreign->id.'/reply', ['reply' => 'Response'])->assertNotFound();
        $this->postJson($base.'/'.$hidden->id.'/reply', ['reply' => 'Response'])->assertConflict();
        $this->postJson($base.'/'.$deleted->id.'/reply', ['reply' => 'Response'])->assertNotFound();
        $this->postJson($base.'/'.$published->id.'/reply', ['reply' => '   '])->assertUnprocessable();
        $this->postJson($base.'/'.$published->id.'/reply', ['reply' => '  Thanks for the review.  '])
            ->assertCreated()->assertJsonPath('data.provider_reply', 'Thanks for the review.');
        $this->postJson($base.'/'.$published->id.'/reply', ['reply' => 'Try again'])->assertConflict();
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'provider.review.replied', 'subject_type' => 'reviews',
            'subject_id' => $published->id, 'actor_id' => $owner->id,
        ]);
    }

    public function test_reply_is_rolled_back_when_audit_creation_fails(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $review = self::review($profile);
        $dispatcher = MarketplaceActivityEvent::getEventDispatcher();
        MarketplaceActivityEvent::setEventDispatcher(clone $dispatcher);
        MarketplaceActivityEvent::creating(function (MarketplaceActivityEvent $event) use ($review): void {
            if ($event->event_type === 'provider.review.replied' && $event->subject_id === $review->id) {
                throw new RuntimeException('Synthetic audit failure.');
            }
        });

        try {
            $this->actingAs($owner, 'web')->postJson('/api/provider/reviews/'.$review->id.'/reply', ['reply' => 'Test'])
                ->assertInternalServerError();
            $this->assertNull($review->fresh()->provider_reply);
            $this->assertNull($review->fresh()->provider_replied_at);
        } finally {
            MarketplaceActivityEvent::setEventDispatcher($dispatcher);
        }
    }

    public static function booking(ProviderProfile $profile, array $fields = []): Booking
    {
        return $profile->bookings()->forceCreate($fields + [
            'customer_id' => User::factory()->create()->id,
            'status' => 'completed',
            'reference' => (string) Str::ulid(),
            'total_amount' => '18.750',
            'subtotal_amount' => '18.750',
            'currency' => 'JOD',
            'agreed_scope' => 'M4 synthetic booking',
        ]);
    }

    public static function review(ProviderProfile $profile, string $status = 'published'): Review
    {
        return self::booking($profile)->review()->forceCreate([
            'status' => $status, 'rating' => 5, 'is_anonymous' => true,
            'comment' => 'Excellent service.', 'review_media' => ['private/test-only'],
        ]);
    }
}
