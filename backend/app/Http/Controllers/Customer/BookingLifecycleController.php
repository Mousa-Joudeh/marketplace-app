<?php

namespace App\Http\Controllers\Customer;

use App\Actions\Booking\ReviewDelivery;
use App\Actions\Booking\TransitionBooking;
use App\Http\Requests\Customer\BookingLifecycleRequest;
use Illuminate\Http\JsonResponse;

final class BookingLifecycleController
{
    public function withdraw(BookingLifecycleRequest $request, TransitionBooking $action, string $booking): JsonResponse
    {
        return $this->transition($request, $action, $booking, 'withdraw');
    }

    public function requestCancellation(BookingLifecycleRequest $request, TransitionBooking $action, string $booking): JsonResponse
    {
        return $this->transition($request, $action, $booking, 'request_cancellation');
    }

    public function complete(BookingLifecycleRequest $request, TransitionBooking $action, string $booking): JsonResponse
    {
        return $this->transition($request, $action, $booking, 'complete');
    }

    public function review(BookingLifecycleRequest $request, ReviewDelivery $action, string $booking, string $delivery): JsonResponse
    {
        $record = $action->execute($request->user(), $booking, $delivery, $request->validated('decision'));

        return BookingController::privateJson(['data' => [
            'id' => (string) $record->id, 'review_state' => $record->review_state,
            'reviewed_at' => $record->reviewed_at?->toISOString(),
        ]]);
    }

    private function transition(BookingLifecycleRequest $request, TransitionBooking $action, string $id, string $type): JsonResponse
    {
        $booking = $action->customer($request->user(), $id, $type);

        return BookingController::privateJson(['data' => [
            'id' => (string) $booking->id, 'status' => $booking->status,
            'cancellation_request' => $booking->cancellation_request,
        ]]);
    }
}
