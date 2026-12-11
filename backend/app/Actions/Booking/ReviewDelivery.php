<?php

namespace App\Actions\Booking;

use App\Models\BookingDelivery;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class ReviewDelivery
{
    public function execute(User $actor, string $bookingId, string $deliveryId, string $decision): BookingDelivery
    {
        return DB::transaction(function () use ($actor, $bookingId, $deliveryId, $decision): BookingDelivery {
            $customer = User::query()->where('role', 'customer')->where('status', 'active')->lockForUpdate()->findOrFail($actor->id);
            abort_unless($customer->hasVerifiedEmail(), 403, 'Verify your email to review a delivery.');
            $booking = $customer->bookings()->lockForUpdate()->findOrFail($bookingId);
            $delivery = $booking->deliveries()->lockForUpdate()->findOrFail($deliveryId);
            if ($delivery->review_state === $decision && (string) $delivery->reviewed_by_user_id === (string) $customer->id) {
                return $delivery;
            }
            $active = $booking->deliveries()->where('booking_item_id', $delivery->booking_item_id)
                ->whereDoesntHave('nextDeliveries')->limit(2)->pluck('id');
            abort_unless($booking->status === 'confirmed' && $delivery->delivery_type === 'final'
                && $active->count() === 1 && (string) $active[0] === (string) $delivery->id
                && $delivery->review_state === null && ! $delivery->review_due_at?->isPast(),
                409, 'This final delivery is not eligible for review.');
            $delivery->forceFill([
                'review_state' => $decision, 'reviewed_at' => now('UTC'), 'reviewed_by_user_id' => $customer->id,
            ])->saveOrFail();
            TransitionBooking::audit('customer.delivery.reviewed', $booking, $customer->id,
                ['delivery_id' => $delivery->id, 'decision' => $decision]);

            return $delivery;
        }, 3);
    }
}
