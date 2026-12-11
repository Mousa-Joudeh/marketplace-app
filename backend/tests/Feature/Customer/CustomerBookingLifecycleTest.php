<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerBookingLifecycleTest extends TestCase
{
    use DatabaseTransactions;

    public function test_pending_withdrawal_is_owned_idempotent_and_preserves_payment_records(): void
    {
        [$customer, , $booking] = CustomerBookingAccessTest::reservation('pending');
        [, , $foreign] = CustomerBookingAccessTest::reservation('pending');
        $url = '/api/customer/bookings/'.$booking->id.'/withdraw';
        $this->actingAs($customer, 'web')->postJson('/api/customer/bookings/'.$foreign->id.'/withdraw')->assertNotFound();
        $this->postJson($url)->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson($url)->assertOk();
        $this->assertDatabaseCount('marketplace_activity_events', 1);

        [$other, , $paid] = CustomerBookingAccessTest::reservation('pending');
        $paid->payments()->forceCreate([
            'method' => 'stripe', 'status' => 'paid', 'currency' => 'JOD', 'amount' => '45.500',
            'transaction_type' => 'charge', 'reference' => (string) Str::ulid(), 'idempotency_key' => (string) Str::uuid(),
        ]);
        app('auth')->forgetGuards();
        $this->actingAs($other, 'web')->postJson('/api/customer/bookings/'.$paid->id.'/withdraw')->assertConflict();
        $this->assertSame('pending', $paid->fresh()->status);
        $this->assertSame(1, $paid->payments()->count());
    }

    public function test_verified_customer_can_request_cancellation_without_changing_confirmed_status(): void
    {
        [$customer, , $booking] = CustomerBookingAccessTest::reservation();
        $booking->forceFill(['starts_at' => now()->addDay()])->saveOrFail();
        $url = '/api/customer/bookings/'.$booking->id.'/cancellation-request';
        $customer->forceFill(['email_verified_at' => null])->saveOrFail();
        $this->actingAs($customer, 'web')->postJson($url)->assertForbidden();
        $customer->forceFill(['email_verified_at' => now()])->saveOrFail();
        $this->postJson($url)->assertOk()->assertJsonPath('data.status', 'confirmed')
            ->assertJsonPath('data.cancellation_request.state', 'pending');
        $this->postJson($url)->assertOk();
        $this->assertDatabaseCount('marketplace_activity_events', 1);
    }
}
