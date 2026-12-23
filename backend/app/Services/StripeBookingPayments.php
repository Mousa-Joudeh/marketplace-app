<?php

namespace App\Services;

use App\Actions\Booking\TransitionBooking;
use App\Models\Booking;
use App\Models\Payment;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Provider\ProviderScheduling;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;

final class StripeBookingPayments
{
    public function __construct(private ProviderScheduling $scheduling) {}

    public function start(User $owner, string $bookingId): array
    {
        $this->testKey();
        $payment = DB::transaction(function () use ($owner, $bookingId): Payment {
            $customer = User::query()->where('role', 'customer')->where('status', 'active')->lockForUpdate()->findOrFail($owner->id);
            abort_unless($customer->hasVerifiedEmail(), 403);
            $booking = $customer->bookings()->lockForUpdate()->findOrFail($bookingId);
            abort_unless($booking->status === 'pending' && $booking->payment_due_at?->isFuture(), 409, 'The payment window is closed.');
            $key = 'capture-charge-'.$booking->id;

            return $booking->payments()->where('idempotency_key', $key)->first() ?? $booking->payments()->forceCreate([
                'idempotency_key' => $key, 'reference' => $key, 'method' => 'stripe', 'transaction_type' => 'charge',
                'status' => 'pending', 'amount' => $booking->total_amount, 'currency' => $booking->currency,
            ]);
        }, 3);
        $cents = self::cents($payment);
        $intent = $payment->external_transaction_id === null
            ? $this->stripe('POST', 'payment_intents', [
                'amount' => $cents, 'currency' => 'usd', 'payment_method_types' => ['card'],
                'metadata' => ['capture_payment_id' => (string) $payment->id],
            ], $payment->idempotency_key)
            : $this->intent($payment->external_transaction_id);
        $this->assertIntent($payment, $intent);
        DB::transaction(function () use ($payment, $intent): void {
            $record = Payment::query()->lockForUpdate()->findOrFail($payment->id);
            abort_unless($record->external_transaction_id === null || $record->external_transaction_id === $intent['id'], 409);
            $record->forceFill(['external_transaction_id' => $intent['id']])->saveOrFail();
        }, 3);
        abort_unless(is_string($intent['client_secret'] ?? null), 503, 'Stripe Test Mode is unavailable.');

        return ['client_secret' => $intent['client_secret'], 'amount_minor' => $cents, 'currency' => 'USD'];
    }

    public function receipt(Payment $payment): array
    {
        abort_unless($payment->method === 'stripe' && $payment->external_transaction_id !== null, 404);
        if ($payment->transaction_type === 'charge') {
            $result = $this->intent($payment->external_transaction_id);
            $this->assertIntent($payment, $result);
            $amount = $result['amount_received'];
        } else {
            abort_unless(preg_match('/\Are_[A-Za-z0-9]+\z/', $payment->external_transaction_id), 404);
            $result = $this->stripe('GET', 'refunds/'.$payment->external_transaction_id);
            $charge = $payment->parentPayment()->firstOrFail();
            $this->assertRefund($charge, $result);
            $amount = $result['amount'];
        }

        return ['amount_minor' => $amount, 'currency' => 'USD', 'status' => $result['status']];
    }

    public function webhook(string $body, string $header): void
    {
        $secret = config('services.stripe.webhook_secret');
        abort_unless(is_string($secret) && str_starts_with($secret, 'whsec_'), 503);
        preg_match('/(?:^|,)t=([0-9]{1,12})(?:,|$)/', $header, $timestamp);
        preg_match_all('/(?:^|,)v1=([a-f0-9]{64})(?=,|$)/', $header, $signatures);
        abort_unless(isset($timestamp[1]) && abs(time() - (int) $timestamp[1]) <= 300, 400);
        $expected = hash_hmac('sha256', $timestamp[1].'.'.$body, $secret);
        abort_unless(collect($signatures[1])->contains(fn ($signature) => hash_equals($expected, $signature)), 400);
        $event = json_decode($body, true);
        abort_unless(is_array($event) && ($event['livemode'] ?? null) === false, 400);
        if (($event['type'] ?? null) === 'refund.updated') {
            $id = $event['data']['object']['id'] ?? null;
            if (is_string($id) && preg_match('/\Are_[A-Za-z0-9]+\z/', $id)) {
                $refund = Payment::query()->where('method', 'stripe')->where('transaction_type', 'refund')->where('external_transaction_id', $id)->first();
                if ($refund !== null) {
                    $this->saveRefund($refund, $this->stripe('GET', 'refunds/'.$id));
                }
            }
            return;
        }
        if (($event['type'] ?? null) !== 'payment_intent.succeeded') {
            return;
        }
        $intentId = $event['data']['object']['id'] ?? null;
        abort_unless(is_string($intentId) && is_int($event['created'] ?? null), 400);
        $intent = $this->intent($intentId);
        $local = $intent['metadata']['capture_payment_id'] ?? null;
        if (! is_string($local) || ! ctype_digit($local)) {
            return;
        }
        $payment = Payment::query()->where('method', 'stripe')->where('transaction_type', 'charge')->findOrFail($local);
        $this->assertIntent($payment, $intent);
        abort_unless($intent['status'] === 'succeeded' && ($intent['amount_received'] ?? null) === self::cents($payment), 409);
        $paidAt = CarbonImmutable::createFromTimestampUTC($event['created']);
        $refund = $this->settle($payment, $intentId, $paidAt);
        if ($refund !== null) {
            $this->sendRefund($refund);
        }
    }

    private function settle(Payment $payment, string $intent, CarbonImmutable $paidAt): ?Payment
    {
        $booking = $payment->booking()->firstOrFail();
        return DB::transaction(function () use ($booking, $payment, $intent, $paidAt): ?Payment {
            $profile = ProviderProfile::withTrashed()->lockForUpdate()->findOrFail($booking->provider_profile_id);
            $provider = $profile->user()->sharedLock()->first();
            $customer = User::query()->whereKey($booking->customer_id)->sharedLock()->first();
            $record = Booking::query()->lockForUpdate()->findOrFail($booking->id);
            $charge = Payment::query()->lockForUpdate()->findOrFail($payment->id);
            abort_unless($charge->external_transaction_id === null || $charge->external_transaction_id === $intent, 409);
            if ($charge->paid_at !== null) {
                return $charge->childPayments()->where('status', 'pending')->first();
            }
            $charge->forceFill(['external_transaction_id' => $intent, 'status' => 'paid',
                'paid_at' => $paidAt, 'processed_at' => now('UTC')])->saveOrFail();
            $eligible = in_array($record->status, ['pending', 'expired'], true) && $record->payment_due_at !== null
                && $paidAt->lt($record->payment_due_at) && $record->total_amount === $charge->amount
                && $customer?->role === 'customer' && $customer->status === 'active' && $customer->hasVerifiedEmail()
                && ! $profile->trashed() && $profile->isOperationalFor($provider) && $provider->hasVerifiedEmail();
            if ($eligible) {
                try {
                    DB::transaction(function () use ($profile, $record): void {
                        $items = $record->items()->orderBy('id')->limit(251)->lockForUpdate()->get();
                        $this->scheduling->confirm($profile, $record, $items);
                    });
                } catch (HttpException $error) {
                    if ($error->getStatusCode() !== 409) {
                        throw $error;
                    }
                    $eligible = false;
                }
            }
            if (! $eligible) {
                return $this->queueRefund($charge, 'late_or_conflicting_payment');
            }
            $record->forceFill(['status' => 'confirmed', 'confirmed_at' => now('UTC')])->saveOrFail();
            TransitionBooking::audit('customer.booking.payment_confirmed', $record, $record->customer_id, ['after' => 'confirmed']);

            return null;
        }, 3);
    }

    public function queueRefund(Payment $charge, string $reason): Payment
    {
        $key = 'capture-refund-'.$charge->id;

        return $charge->childPayments()->where('idempotency_key', $key)->first() ?? $charge->childPayments()->forceCreate([
            'idempotency_key' => $key, 'booking_id' => $charge->booking_id, 'reference' => $key, 'method' => 'stripe', 'transaction_type' => 'refund',
            'status' => 'pending', 'amount' => $charge->amount, 'currency' => $charge->currency, 'refund_reason' => $reason,
        ]);
    }

    public function sendRefund(Payment $refund): void
    {
        $charge = $refund->parentPayment()->firstOrFail();
        try {
            $intent = $this->intent($charge->external_transaction_id);
            $this->assertIntent($charge, $intent);
            abort_unless(($intent['status'] ?? null) === 'succeeded' && ($intent['amount_received'] ?? null) === self::cents($charge), 409);
            $result = $refund->external_transaction_id === null
                ? $this->stripe('POST', 'refunds', ['payment_intent' => $intent['id'], 'amount' => $intent['amount_received']], $refund->idempotency_key)
                : $this->stripe('GET', 'refunds/'.$refund->external_transaction_id);
            $this->saveRefund($refund, $result);
        } catch (HttpException $error) {
            $refund->newQuery()->whereKey($refund->id)->where('status', 'pending')->update(['failure_code' => 'stripe_retry_required']);
            Log::warning('Stripe test refund needs reconciliation.', ['payment_id' => $refund->id]);
            throw $error;
        }
    }

    private function saveRefund(Payment $refund, array $result): void
    {
        $charge = $refund->parentPayment()->firstOrFail();
        $this->assertRefund($charge, $result);
        $status = match ($result['status'] ?? null) {
            'succeeded' => 'refunded',
            'failed', 'canceled' => 'failed',
            default => 'pending',
        };
        $refund->newQuery()->whereKey($refund->id)->where('status', 'pending')->update([
            'external_transaction_id' => $result['id'], 'status' => $status,
            'failure_code' => $status === 'failed' ? 'stripe_refund_failed' : null,
            'processed_at' => $status === 'pending' ? null : now('UTC'),
        ]);
    }

    private function assertRefund(Payment $charge, array $result): void
    {
        abort_unless(($result['object'] ?? null) === 'refund' && is_string($result['id'] ?? null)
            && preg_match('/\Are_[A-Za-z0-9]+\z/', $result['id'])
            && ($result['payment_intent'] ?? null) === $charge->external_transaction_id
            && ($result['currency'] ?? null) === 'usd' && ($result['amount'] ?? null) === self::cents($charge), 409);
    }

    private static function cents(Payment $payment): int
    {
        abort_unless($payment->currency === 'JOD' && preg_match('/\A[0-9]{1,9}\.[0-9]{3}\z/', $payment->amount), 409);

        return intdiv((int) str_replace('.', '', $payment->amount) * 141044 + 500000, 1000000);
    }

    private function intent(string $id): array
    {
        abort_unless(preg_match('/\Api_[A-Za-z0-9]+\z/', $id), 400);

        $intent = $this->stripe('GET', 'payment_intents/'.$id);
        abort_unless(($intent['id'] ?? null) === $id, 409);

        return $intent;
    }

    private function assertIntent(Payment $payment, array $intent): void
    {
        abort_unless(($intent['object'] ?? null) === 'payment_intent'
            && ($intent['livemode'] ?? null) === false && is_string($intent['id'] ?? null)
            && preg_match('/\Api_[A-Za-z0-9]+\z/', $intent['id'])
            && ($intent['metadata']['capture_payment_id'] ?? null) === (string) $payment->id
            && ($intent['currency'] ?? null) === 'usd' && ($intent['amount'] ?? null) === self::cents($payment), 409);
    }

    private function stripe(string $method, string $path, array $fields = [], ?string $key = null): array
    {
        $request = Http::baseUrl('https://api.stripe.com/v1/')->withToken($this->testKey())->asForm()->timeout(10);
        if ($key !== null) {
            $request->withHeader('Idempotency-Key', $key);
        }
        try {
            $response = $method === 'POST' ? $request->post($path, $fields) : $request->get($path);
        } catch (ConnectionException) {
            abort(503, 'Stripe Test Mode is unavailable.');
        }
        $data = $response->json();
        abort_unless($response->successful() && is_array($data),
            503, 'Stripe Test Mode is unavailable.');

        return $data;
    }

    private function testKey(): string
    {
        $secret = config('services.stripe.test_key');
        abort_unless(is_string($secret) && str_starts_with($secret, 'sk_test_'), 503, 'Stripe Test Mode is unavailable.');

        return $secret;
    }
}
