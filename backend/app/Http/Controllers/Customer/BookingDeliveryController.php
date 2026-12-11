<?php

namespace App\Http\Controllers\Customer;

use App\Models\Booking;
use App\Models\BookingDelivery;
use App\Services\Provider\ProviderBookingFiles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class BookingDeliveryController
{
    public function index(Request $request, string $booking): JsonResponse
    {
        $filters = BookingController::filters($request, [
            'type' => ['sometimes', Rule::in(['draft', 'final'])],
        ]);
        $query = $this->deliveryBooking($request, $booking)->deliveries();
        if (isset($filters['type'])) {
            $query->where('delivery_type', $filters['type']);
        }
        $page = $query->orderByDesc('delivered_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString()->through($this->data(...));

        return BookingController::privateJson($page);
    }

    public function show(Request $request, string $booking, string $delivery): JsonResponse
    {
        $record = $this->deliveryBooking($request, $booking)->deliveries()->findOrFail($delivery);

        return BookingController::privateJson(['data' => $this->data($record)]);
    }

    public function download(Request $request, ProviderBookingFiles $files, string $booking, string $delivery): StreamedResponse
    {
        return DB::transaction(function () use ($request, $files, $booking, $delivery): StreamedResponse {
            BookingController::lockCustomer($request);
            $record = $this->deliveryBooking($request, $booking, true)->deliveries()->findOrFail($delivery);
            abort_unless($record->source_type === 'upload', 404);
            $response = $files->download($record->file_reference, $record->original_name);
            BookingController::auditDownload('customer.booking_delivery.file_accessed', $record, $request);

            return $response;
        });
    }

    private function deliveryBooking(Request $request, string $booking, bool $lock = false): Booking
    {
        $record = BookingController::owned($request, $booking, $lock);
        abort_unless(in_array($record->status, ['confirmed', 'completed', 'cancelled'], true), 404);

        return $record;
    }

    private function data(BookingDelivery $delivery): array
    {
        $upload = $delivery->source_type === 'upload';
        $url = $delivery->source_type === 'external_link' ? $delivery->file_reference : null;
        $safe = is_string($url) && filter_var($url, FILTER_VALIDATE_URL)
            && strtolower(parse_url($url, PHP_URL_SCHEME) ?? '') === 'https'
            && parse_url($url, PHP_URL_USER) === null && parse_url($url, PHP_URL_PASS) === null;

        return [
            ...$delivery->only(['id', 'title', 'source_type', 'delivery_type', 'booking_item_id', 'previous_delivery_id', 'delivered_at']),
            'external_url' => $safe ? $url : null,
            'review_state' => $delivery->review_state,
            'review_due_at' => $delivery->review_due_at?->toISOString(),
            'reviewed_at' => $delivery->reviewed_at?->toISOString(),
            'file' => $upload ? [
                'name' => $delivery->original_name,
                'mime_type' => $delivery->mime_type,
                'size_bytes' => $delivery->size_bytes,
                'download_path' => route('customer.bookings.deliveries.download', [
                    'booking' => $delivery->booking_id, 'delivery' => $delivery->id,
                ], absolute: false),
            ] : null,
        ];
    }
}
