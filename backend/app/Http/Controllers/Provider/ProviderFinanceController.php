<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderFinanceRequest;
use App\Models\Booking;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderCsvExport;
use App\Services\Provider\ProviderFinance;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderFinanceController extends Controller
{
    public function summary(ProviderFinanceRequest $request, ProviderFinance $finance): JsonResponse
    {
        return response()->json(['data' => $finance->summary(ProviderCatalog::profile($request->user()), $request->validated())]);
    }

    public function export(ProviderFinanceRequest $request, ProviderFinance $finance, ProviderCsvExport $export): StreamedResponse
    {
        $bookings = $finance->bookings(ProviderCatalog::profile($request->user()), $request->validated());

        return $export->download($bookings->orderBy('confirmed_at')->orderBy('id'), 'finance-booking-value.csv', [
            'reference' => 'reference', 'status' => 'status', 'confirmed_at' => 'confirmed_at_utc',
            'currency' => 'currency', 'total_amount' => 'booking_value',
        ], fn (Booking $booking) => [
            $booking->reference, $booking->status, $booking->confirmed_at->toISOString(), $booking->currency, $booking->total_amount,
        ]);
    }
}
