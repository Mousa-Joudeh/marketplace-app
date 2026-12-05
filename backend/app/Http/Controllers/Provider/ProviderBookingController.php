<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderBookingRequest;
use App\Http\Resources\Provider\ProviderBookingResource;
use App\Models\Booking;
use App\Services\Provider\ProviderBookings;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderCsvExport;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderBookingController extends Controller
{
    public function index(ProviderBookingRequest $request, ProviderBookings $bookings): AnonymousResourceCollection
    {
        $filters = $request->validated();
        $profile = ProviderCatalog::profile($request->user());

        return ProviderBookingResource::collection($bookings->filtered($profile, $filters)
            ->paginate($filters['per_page'] ?? 25)->appends($filters));
    }

    public function show(ProviderBookingRequest $request, string $booking): ProviderBookingResource
    {
        $record = ProviderBookings::find(ProviderCatalog::profile($request->user()), $booking);

        return new ProviderBookingResource(ProviderBookings::withItems($record));
    }

    public function accept(ProviderBookingRequest $request, ProviderBookings $bookings, string $booking): ProviderBookingResource
    {
        return new ProviderBookingResource($bookings->decide($request->user(), $booking, accept: true));
    }

    public function reject(ProviderBookingRequest $request, ProviderBookings $bookings, string $booking): ProviderBookingResource
    {
        return new ProviderBookingResource($bookings->decide($request->user(), $booking, accept: false, reason: $request->validated('reason')));
    }

    public function export(ProviderBookingRequest $request, ProviderBookings $bookings, ProviderCsvExport $export): StreamedResponse
    {
        return $export->download($bookings->filtered(ProviderCatalog::profile($request->user()), $request->validated()), 'bookings.csv', [
            'reference' => 'reference', 'status' => 'status', 'created_at' => 'created_at_utc',
            'starts_at' => 'starts_at_utc', 'ends_at' => 'ends_at_utc', 'currency' => 'currency', 'total_amount' => 'booking_value',
        ], fn (Booking $booking) => [
            $booking->reference, $booking->status, $booking->created_at->toISOString(),
            $booking->starts_at?->toISOString(), $booking->ends_at?->toISOString(), $booking->currency, $booking->total_amount,
        ]);
    }
}
