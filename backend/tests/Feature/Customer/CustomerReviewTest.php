<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerReviewTest extends TestCase
{
    use DatabaseTransactions;

    public function test_listing_reviews_and_distribution_share_public_single_root_attribution(): void
    {
        [, , $booking, $category, $space] = CustomerAvailabilityTest::fixture();
        $otherSpace = CustomerAvailabilityTest::space($booking->providerProfile, $category);
        foreach ([
            [5, 'published', 'single'],
            [3, 'published', 'single'],
            [2, 'hidden', 'single'],
            [4, 'published', 'multiple'],
            [1, 'published', 'child'],
            [2, 'published', 'deleted'],
        ] as [$rating, $status, $shape]) {
            $reservation = $booking->replicate()->forceFill(['reference' => 'F4-'.Str::ulid()]);
            $reservation->saveOrFail();
            $item = [
                'space_id' => $shape === 'child' ? $otherSpace->id : $space->id,
                'item_role' => 'primary', 'title_snapshot' => 'Fixture space', 'quantity' => 1, 'unit_price' => '17.555',
                'pricing_unit_snapshot' => 'hourly', 'line_total_amount' => '17.555',
            ];
            $root = $reservation->items()->forceCreate($item);
            if ($shape === 'multiple') {
                $reservation->items()->forceCreate(array_replace($item, ['space_id' => $otherSpace->id]));
            } elseif ($shape === 'child') {
                $reservation->items()->forceCreate(array_replace($item, ['space_id' => $space->id, 'parent_booking_item_id' => $root->id]));
            }
            $review = $reservation->review()->forceCreate(['rating' => $rating, 'status' => $status, 'is_anonymous' => true]);
            if ($shape === 'deleted') {
                $review->delete();
            }
        }

        $detail = '/api/marketplace/listings/spaces/'.$space->slug;
        $this->getJson($detail)->assertOk()->assertJsonPath('data.rating.count', 2)->assertJsonPath('data.rating.average', 4);
        $this->getJson($detail.'/reviews?rating=5')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.rating', 5)->assertJsonPath('data.0.is_anonymous', true)
            ->assertJsonMissingPath('data.0.booking_id')->assertJsonMissingPath('data.0.customer_id')
            ->assertJsonPath('summary.count', 2)->assertJsonPath('summary.average', 4)
            ->assertJsonPath('summary.distribution', [
                ['rating' => 1, 'count' => 0],
                ['rating' => 2, 'count' => 0],
                ['rating' => 3, 'count' => 1],
                ['rating' => 4, 'count' => 0],
                ['rating' => 5, 'count' => 1],
            ]);
        $space->forceFill(['status' => 'hidden'])->saveOrFail();
        $this->getJson($detail.'/reviews')->assertNotFound();
    }

    public function test_completed_owner_can_submit_one_moderated_media_review(): void
    {
        Storage::fake('local');
        [$customer, , $booking] = CustomerBookingAccessTest::reservation();
        $url = '/api/customer/bookings/'.$booking->id.'/review';
        $profile = $booking->providerProfile;
        $public = '/api/marketplace/providers/'.$profile->slug.'/reviews';

        $this->actingAs($customer, 'web')->postJson($url, ['rating' => 5])->assertConflict();
        $booking->forceFill(['status' => 'completed', 'completed_at' => now()])->saveOrFail();
        $this->postJson($url, ['rating' => 6])->assertUnprocessable();
        $this->postJson($url, ['rating' => 5, 'status' => 'published'])->assertUnprocessable();
        $review = $this->post($url, [
            'rating' => 5, 'title' => 'Synthetic review', 'media' => [UploadedFile::fake()->image('review.png', 4, 4)],
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.status', 'hidden')
            ->assertJsonPath('data.is_anonymous', true)->json('data');
        $this->postJson($url, ['rating' => 4])->assertConflict();
        $this->getJson($review['media'][0])->assertOk()->assertHeader('Content-Type', 'image/png');
        $actual = $booking->review()->firstOrFail();
        $imageUrl = $public.'/'.$actual->id.'/media/'.$actual->review_media[0]['id'];
        $this->getJson($imageUrl)->assertNotFound();
        $this->getJson($public)->assertOk()->assertJsonCount(0, 'data');

        Auth::forgetGuards();
        $foreign = User::factory()->create(['status' => 'active']);
        $this->actingAs($foreign, 'web')->getJson($review['media'][0])->assertNotFound();
        $this->getJson($url)->assertNotFound();

        Auth::forgetGuards();
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin, 'web')->patchJson('/api/admin/reviews/'.$actual->id.'/status', [
            'status' => 'published', 'reason' => 'Reviewed synthetic media.',
        ])->assertOk();
        $this->getJson($public)->assertOk()->assertJsonPath('data.0.title', 'Synthetic review')
            ->assertJsonMissingPath('data.0.customer_id')->assertJsonMissingPath('data.0.review_media');
        $this->getJson($imageUrl)->assertNotFound();
        $this->patchJson('/api/admin/reviews/'.$actual->id.'/status', [
            'status' => 'hidden', 'reason' => 'Hide synthetic media.',
        ])->assertOk();
        $this->getJson($imageUrl)->assertNotFound();
    }
}
