<?php

namespace App\Http\Controllers\Customer;

use App\Services\StripeBookingPayments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class StripePaymentController
{
    public function store(Request $request, StripeBookingPayments $payments, string $booking): JsonResponse
    {
        BookingController::validateFields($request->all(), []);

        return BookingController::privateJson(['data' => $payments->start($request->user(), $booking)]);
    }

    public function webhook(Request $request, StripeBookingPayments $payments): Response
    {
        $payments->webhook($request->getContent(), $request->header('Stripe-Signature', ''));

        return response()->noContent();
    }

    public function show(Request $request, StripeBookingPayments $payments, string $booking, string $payment): JsonResponse
    {
        $record = BookingController::owned($request, $booking)->payments()->findOrFail($payment);

        return BookingController::privateJson(['data' => $payments->receipt($record)]);
    }
}
