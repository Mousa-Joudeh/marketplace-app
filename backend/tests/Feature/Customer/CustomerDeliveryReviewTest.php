<?php

namespace Tests\Feature\Customer;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class CustomerDeliveryReviewTest extends TestCase
{
    use DatabaseTransactions;

    public function test_review_is_version_scoped_immutable_and_completion_requires_approval(): void
    {
        [$customer, $provider, $booking] = CustomerBookingAccessTest::reservation();
        [, , $foreign] = CustomerBookingAccessTest::reservation();
        $booking->forceFill(['ends_at' => now()->subHour()])->saveOrFail();
        $uri = '/api/provider/bookings/'.$booking->id.'/deliveries';
        $fields = ['title' => 'Version', 'delivery_type' => 'final', 'external_url' => 'https://example.test/fixture'];
        $first = $this->actingAs($provider, 'web')->postJson($uri, $fields)->assertCreated()->json('data.id');
        Auth::forgetGuards();
        $base = '/api/customer/bookings/'.$booking->id;
        $this->actingAs($customer, 'web')->postJson($base.'/complete')->assertConflict();
        $this->postJson('/api/customer/bookings/'.$foreign->id.'/deliveries/'.$first.'/review', ['decision' => 'approved'])->assertNotFound();
        $this->postJson($base.'/deliveries/'.$first.'/review', ['decision' => 'revision_requested'])->assertOk();
        $this->postJson($base.'/deliveries/'.$first.'/review', ['decision' => 'approved'])->assertConflict();

        Auth::forgetGuards();
        $second = $this->actingAs($provider, 'web')->postJson($uri, $fields + ['previous_delivery_id' => $first])
            ->assertCreated()->json('data.id');
        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->postJson($base.'/deliveries/'.$second.'/review', ['decision' => 'approved'])
            ->assertOk()->assertJsonPath('data.review_state', 'approved');
        $this->postJson($base.'/deliveries/'.$second.'/review', ['decision' => 'approved'])->assertOk();
        $this->postJson($base.'/complete')->assertOk()->assertJsonPath('data.status', 'completed');
        $this->postJson($base.'/complete')->assertOk();
        $this->assertNotNull($booking->fresh()->completed_at);
        $this->assertDatabaseHas('marketplace_activity_events', ['event_type' => 'customer.booking.complete', 'subject_id' => $booking->id]);
    }
}
