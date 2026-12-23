<?php

namespace App\Actions\Booking;

use App\Models\Booking;
use App\Models\MarketplaceActivityEvent;
use App\Models\Payment;
use App\Models\User;
use App\Services\Provider\ProviderScheduling;
use App\Services\StripeBookingPayments;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

final class TransitionBooking
{
    public function __construct(private ProviderScheduling $scheduling, private StripeBookingPayments $payments) {}

    public function customer(User $actor, string $id, string $action): Booking
    {
        return DB::transaction(function () use ($actor, $id, $action): Booking {
            $customer = User::query()->where('role', 'customer')->where('status', 'active')->lockForUpdate()->findOrFail($actor->id);
            abort_unless($customer->hasVerifiedEmail(), 403, 'Verify your email to change a booking.');
            $booking = $customer->bookings()->lockForUpdate()->findOrFail($id);
            $before = $booking->status;

            match ($action) {
                'withdraw' => $this->withdraw($booking, $customer),
                'request_cancellation' => $this->requestCancellation($booking),
                'complete' => $this->complete($booking),
                default => throw new LogicException('Unknown Customer booking action.'),
            };

            if ($booking->isDirty()) {
                $booking->forceFill(['updated_by' => $customer->id])->saveOrFail();
                self::audit('customer.booking.'.$action, $booking, $customer->id, ['before' => $before, 'after' => $booking->status]);
            }

            return $booking;
        }, 3);
    }

    public function decideCancellation(User $actor, string $id, bool $approve, string $reason, ?string $requestId): Booking
    {
        return DB::transaction(function () use ($actor, $id, $approve, $reason, $requestId): Booking {
            abort_unless(User::query()->whereKey($actor->id)->where('role', 'admin')->where('status', 'active')->sharedLock()->first(['id']), 403);
            $booking = Booking::query()->lockForUpdate()->findOrFail($id);
            abort_unless($booking->status === 'confirmed', 409, 'Only confirmed bookings can be cancelled here.');
            $request = $booking->cancellation_request ?? [];
            $pending = ($request['state'] ?? null) === 'pending';
            $expected = $request['id'] ?? $request['requested_at'] ?? null;
            abort_if($pending ? $requestId === null || $requestId !== $expected : $requestId !== null,
                409, 'The cancellation request has changed.');
            if (! $approve) {
                abort_unless($pending, 409, 'There is no pending cancellation request.');
            } else {
                $charge = $this->assertConfirmedCancellationAllowed($booking);
                if ($charge !== null) {
                    $this->payments->queueRefund($charge, 'admin_approved_cancellation');
                }
                $this->cancel($booking, $actor->id, $reason);
            }
            $booking->forceFill([
                'updated_by' => $actor->id,
                'cancellation_request' => $request + ['source' => 'admin'],
            ]);
            $booking->cancellation_request = array_replace($booking->cancellation_request, [
                'state' => $approve ? 'approved' : 'rejected', 'decided_at' => now('UTC')->toISOString(),
            ]);
            $booking->saveOrFail();
            self::audit($approve ? 'admin.booking.cancelled' : 'admin.booking.cancellation_rejected',
                $booking, $actor->id, ['after' => $booking->status, 'request_id' => $expected, 'reason' => $reason]);

            return $booking;
        }, 3);
    }

    private function withdraw(Booking $booking, User $customer): void
    {
        if ($booking->status === 'cancelled' && (string) $booking->cancelled_by_user_id === (string) $customer->id) {
            return;
        }
        abort_unless($booking->status === 'pending' && ! $booking->payments()->exists(), 409,
            'Only pending bookings without payment records can be withdrawn.');
        $this->cancel($booking, $customer->id, 'Withdrawn by the Customer.');
    }

    private function requestCancellation(Booking $booking): void
    {
        $this->assertConfirmedCancellationAllowed($booking);
        if (($booking->cancellation_request['state'] ?? null) !== 'pending') {
            $booking->cancellation_request = ['id' => (string) Str::ulid(), 'state' => 'pending',
                'requested_at' => now('UTC')->toISOString(), 'source' => 'customer'];
        }
    }

    private function assertConfirmedCancellationAllowed(Booking $booking): ?Payment
    {
        abort_unless($booking->status === 'confirmed' && $booking->starts_at?->isFuture() && ! $booking->deliveries()->exists(),
            409, 'Only an upcoming confirmed booking without deliveries is eligible.');
        $payments = $booking->payments()->limit(2)->lockForUpdate()->get();
        if ($payments->isEmpty()) {
            return null;
        }
        $charge = $payments->first();
        abort_unless($payments->count() === 1 && $charge->method === 'stripe' && $charge->transaction_type === 'charge'
            && $charge->status === 'paid' && $charge->amount === $booking->total_amount && $charge->paid_at !== null
            && $charge->idempotency_key === 'capture-charge-'.$booking->id
            && $charge->external_transaction_id !== null, 409, 'This payment requires manual review.');

        return $charge;
    }

    private function cancel(Booking $booking, int $actor, string $reason): void
    {
        $booking->forceFill([
            'status' => 'cancelled', 'cancelled_at' => now('UTC'),
            'cancelled_by_user_id' => $actor, 'cancellation_reason' => $reason,
        ]);
    }

    private function complete(Booking $booking): void
    {
        if ($booking->status === 'completed') {
            return;
        }
        abort_unless($booking->status === 'confirmed'
            && ($booking->cancellation_request['state'] ?? null) !== 'pending', 409, 'The booking is not ready for completion.');
        $this->scheduling->assertElapsedReservations($booking);
        $active = $booking->deliveries()->whereDoesntHave('nextDeliveries')->limit(2)->get();
        abort_unless($active->count() === 1 && $active[0]->booking_item_id === null
            && $active[0]->delivery_type === 'final' && $active[0]->review_state === 'approved',
            409, 'Completion requires an approved booking-level final delivery.');
        $booking->forceFill(['status' => 'completed', 'completed_at' => now('UTC')]);
    }

    public static function audit(string $type, Booking $booking, int $actor, array $metadata): void
    {
        (new MarketplaceActivityEvent)->forceFill([
            'event_type' => $type, 'subject_type' => 'bookings', 'subject_id' => $booking->id,
            'actor_id' => $actor, 'occurred_at' => now('UTC'), 'metadata' => $metadata,
        ])->saveOrFail();
    }
}
