<?php

namespace Tests\Feature\Customer;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\User;
use App\Services\StripeBookingPayments;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

final class StripeBookingPaymentTest extends TestCase
{
    use DatabaseTransactions;

    public function test_booking_replay_and_verified_stripe_events_confirm_one_booking_and_refund_the_conflict(): void
    {
        config(['services.stripe.test_key' => 'sk_test_fixture', 'services.stripe.webhook_secret' => 'whsec_fixture']);
        Http::preventStrayRequests();
        $refundUnavailable = false;
        Http::fake(function (Request $request) use (&$refundUnavailable) {
            $path = parse_url($request->url(), PHP_URL_PATH);
            $data = $request->data();
            if ($request->method() === 'POST' && $path === '/v1/payment_intents') {
                $this->assertSame(1238, $data['amount']);
                $this->assertSame('usd', $data['currency']);

                return Http::response($this->intent((string) $data['metadata']['capture_payment_id'], false));
            }
            if ($request->method() === 'GET' && str_starts_with($path, '/v1/payment_intents/pi_')) {
                return Http::response($this->intent(substr(strrchr($path, '/'), 4), true));
            }
            $this->assertSame('/v1/refunds', $path);
            $this->assertSame(1238, $data['amount']);
            if ($refundUnavailable) {
                return Http::response([], 503);
            }

            return Http::response(['object' => 'refund', 'id' => 're_'.substr($data['payment_intent'], 3),
                'payment_intent' => $data['payment_intent'], 'amount' => 1238, 'currency' => 'usd', 'status' => 'succeeded']);
        });

        [$customer, $provider, , , $space] = CustomerAvailabilityTest::fixture();
        $day = CustomerAvailabilityTest::DAY;
        $url = '/api/customer/bookings/spaces/'.$space->slug;
        $slot = ['unit' => 'hourly', 'participant_count' => 2, 'starts_at' => $day.'T06:00:00Z',
            'ends_at' => $day.'T06:30:00Z', 'client_request_id' => (string) Str::uuid()];
        $this->actingAs($customer, 'web');
        $first = $this->postJson($url, $slot)->assertCreated()->assertJsonPath('data.total_amount', '8.778')->json('data.id');
        $this->postJson($url, $slot)->assertOk()->assertJsonPath('data.id', $first);
        $this->postJson($url, array_replace($slot, ['participant_count' => 3]))->assertConflict();
        $second = $this->postJson($url, array_replace($slot, ['client_request_id' => (string) Str::uuid()]))
            ->assertCreated()->json('data.id');
        $late = $this->postJson($url, array_replace($slot, [
            'client_request_id' => (string) Str::uuid(), 'starts_at' => $day.'T06:30:00Z', 'ends_at' => $day.'T07:00:00Z',
        ]))->assertCreated()->json('data.id');

        Auth::forgetGuards();
        $this->actingAs($provider, 'web');
        foreach ([$first, $second, $late] as $id) {
            $this->postJson('/api/provider/bookings/'.$id.'/accept')->assertOk()->assertJsonPath('data.status', 'pending');
            $this->assertTrue(Booking::findOrFail($id)->payment_due_at->isFuture());
        }
        Auth::forgetGuards();
        $this->actingAs($customer, 'web');
        foreach ([$first, $second, $late] as $id) {
            $this->postJson('/api/customer/bookings/'.$id.'/payments/stripe')
                ->assertOk()->assertJsonPath('data.amount_minor', 1238)->assertJsonPath('data.currency', 'USD');
        }

        $winner = Booking::findOrFail($first)->payments()->sole();
        $loser = Booking::findOrFail($second)->payments()->sole();
        $expired = Booking::findOrFail($late);
        $expired->forceFill(['status' => 'expired', 'payment_due_at' => now('UTC')->subSecond()])->saveOrFail();
        $latePayment = $expired->payments()->sole();
        $this->sendWebhook($winner, false)->assertBadRequest();
        $this->sendWebhook($winner)->assertNoContent();
        $this->sendWebhook($loser)->assertNoContent();
        $this->sendWebhook($loser)->assertNoContent();
        $this->sendWebhook($latePayment)->assertNoContent();
        $this->assertSame('expired', $expired->fresh()->status);
        $this->assertSame('refunded', $latePayment->childPayments()->sole()->status);
        $this->assertSame('confirmed', $winner->booking()->firstOrFail()->status);
        $this->assertSame('pending', $loser->booking()->firstOrFail()->status);
        $this->assertSame('8.778', $winner->fresh()->amount);
        $this->assertSame('refunded', $loser->childPayments()->sole()->status);
        $this->getJson('/api/customer/bookings/'.$first.'/payments/'.$winner->id.'/stripe')
            ->assertOk()->assertExactJson(['data' => ['amount_minor' => 1238, 'currency' => 'USD', 'status' => 'succeeded']]);
        Http::assertSentCount(12);

        $requestId = $this->postJson('/api/customer/bookings/'.$first.'/cancellation-request')
            ->assertOk()->json('data.cancellation_request.id');
        Auth::forgetGuards();
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin, 'web')->postJson('/api/admin/bookings/'.$first.'/cancellation', [
            'request_id' => $requestId, 'decision' => 'approve', 'reason' => 'Synthetic cancellation',
        ])->assertOk()->assertJsonPath('data.status', 'cancelled');
        $refund = $winner->childPayments()->sole();
        $this->assertSame('pending', $refund->status);
        $refundUnavailable = true;
        try {
            app(StripeBookingPayments::class)->sendRefund($refund);
            $this->fail('The fake gateway was unavailable.');
        } catch (HttpException $error) {
            $this->assertSame(503, $error->getStatusCode());
        }
        $this->assertSame('stripe_retry_required', $refund->fresh()->failure_code);
        $refundUnavailable = false;
        app(StripeBookingPayments::class)->sendRefund($refund->fresh());
        $this->assertSame('refunded', $winner->childPayments()->sole()->status);
    }

    private function intent(string $id, bool $paid): array
    {
        return ['object' => 'payment_intent', 'id' => 'pi_'.$id, 'livemode' => false, 'currency' => 'usd',
            'amount' => 1238, 'amount_received' => $paid ? 1238 : 0, 'status' => $paid ? 'succeeded' : 'requires_payment_method',
            'metadata' => ['capture_payment_id' => $id], 'client_secret' => 'synthetic_client_secret'];
    }

    private function sendWebhook(Payment $payment, bool $valid = true)
    {
        $body = json_encode(['livemode' => false, 'type' => 'payment_intent.succeeded', 'created' => time(),
            'data' => ['object' => ['id' => $payment->external_transaction_id]]], JSON_THROW_ON_ERROR);
        $timestamp = time();
        $signature = hash_hmac('sha256', $timestamp.'.'.$body, $valid ? 'whsec_fixture' : 'wrong');

        return $this->call('POST', '/api/stripe/test-webhook', [], [], [], [
            'HTTP_STRIPE_SIGNATURE' => 't='.$timestamp.',v1='.$signature, 'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
        ], $body);
    }
}
