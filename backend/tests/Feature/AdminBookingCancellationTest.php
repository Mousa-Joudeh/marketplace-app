<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Tests\Feature\Customer\CustomerBookingAccessTest;
use Tests\TestCase;

final class AdminBookingCancellationTest extends TestCase
{
    use DatabaseTransactions;

    public function test_only_admin_can_cancel_an_eligible_confirmed_booking(): void
    {
        [$customer, , $booking] = CustomerBookingAccessTest::reservation();
        $booking->forceFill(['starts_at' => now()->addDay(), 'ends_at' => now()->addDay()->addHour()])->saveOrFail();
        $url = '/api/admin/bookings/'.$booking->id.'/cancellation';
        $this->actingAs($customer, 'web')->postJson($url, ['decision' => 'approve', 'reason' => 'Synthetic'])->assertForbidden();
        $requestId = $this->postJson('/api/customer/bookings/'.$booking->id.'/cancellation-request')
            ->assertOk()->json('data.cancellation_request.id');
        Auth::forgetGuards();
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $decision = ['decision' => 'approve', 'reason' => 'Synthetic'];
        $this->actingAs($admin, 'web')->postJson($url, $decision + ['request_id' => 'stale-request'])->assertConflict();
        $this->postJson($url, $decision + ['request_id' => $requestId])
            ->assertOk()->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.cancellation_request.state', 'approved');
        $this->assertSame($admin->id, $booking->fresh()->cancelled_by_user_id);
        $this->assertDatabaseHas('marketplace_activity_events', ['event_type' => 'admin.booking.cancelled', 'subject_id' => $booking->id]);
    }
}
