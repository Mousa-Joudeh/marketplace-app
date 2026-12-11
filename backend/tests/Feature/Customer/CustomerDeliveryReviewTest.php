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
        $booking->forceFill(['starts_at' => now()->subHours(2), 'ends_at' => now()->subHour()])->saveOrFail();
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
        $this->actingAs($provider, 'web')->getJson($uri.'/'.$first)->assertOk()
            ->assertJsonPath('data.review_state', 'revision_requested')->assertJsonMissingPath('data.reviewed_by_user_id');
        $second = $this->postJson($uri, $fields + ['previous_delivery_id' => $first])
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

    public function test_completion_fails_closed_on_unknown_or_future_reservation_windows(): void
    {
        [$customer, $provider, $booking] = CustomerBookingAccessTest::reservation();
        $past = now()->subHours(2);
        $future = now()->addHour();
        $booking->deliveries()->forceCreate([
            'title' => 'Approved final fixture', 'delivery_type' => 'final', 'source_type' => 'external_link',
            'file_reference' => 'https://example.test/final', 'delivered_at' => $past, 'delivered_by_user_id' => $provider->id,
            'review_state' => 'approved',
        ]);
        $uri = '/api/customer/bookings/'.$booking->id.'/complete';
        $this->actingAs($customer, 'web')->postJson($uri)->assertConflict();
        $booking->forceFill(['starts_at' => $past, 'ends_at' => $past->copy()->addHour()])->saveOrFail();
        $item = $booking->items()->forceCreate([
            'item_role' => 'primary', 'title_snapshot' => 'Synthetic reservation', 'quantity' => 1,
            'unit_price' => '10.000', 'pricing_unit_snapshot' => 'fixed', 'line_total_amount' => '10.000', 'starts_at' => $past, 'ends_at' => $future,
        ]);
        $this->postJson($uri)->assertConflict();
        $item->forceFill(['ends_at' => $booking->ends_at, 'details_snapshot' => ['reservation_intervals' => [
            ['starts_at' => $past->toIso8601String(), 'ends_at' => $future->toIso8601String()],
        ]]])->saveOrFail();
        $this->postJson($uri)->assertConflict();
        $item->forceFill(['details_snapshot' => ['reservation_intervals' => [
            ['starts_at' => 'yesterday', 'ends_at' => 'today'],
        ]]])->saveOrFail();
        $this->postJson($uri)->assertConflict();
        $this->assertSame('confirmed', $booking->fresh()->status);
        $item->forceFill(['details_snapshot' => ['reservation_intervals' => [
            ['starts_at' => $past->toIso8601String(), 'ends_at' => $booking->ends_at->toIso8601String()],
        ]]])->saveOrFail();
        $this->postJson($uri)->assertOk()->assertJsonPath('data.status', 'completed');
    }
}
