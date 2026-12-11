<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class CustomerReviewTest extends TestCase
{
    use DatabaseTransactions;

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
