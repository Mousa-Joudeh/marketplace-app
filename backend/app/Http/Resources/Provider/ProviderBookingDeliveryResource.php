<?php

namespace App\Http\Resources\Provider;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderBookingDeliveryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $delivery = $this->resource;
        $uploaded = $delivery->source_type === 'upload';
        $url = $uploaded ? null : $delivery->file_reference;
        $safeLink = $url !== null && filter_var($url, FILTER_VALIDATE_URL)
            && strtolower(parse_url($url, PHP_URL_SCHEME) ?? '') === 'https'
            && parse_url($url, PHP_URL_USER) === null && parse_url($url, PHP_URL_PASS) === null;

        return [
            ...$delivery->only(['id', 'title', 'notes', 'source_type', 'delivery_type', 'booking_item_id', 'previous_delivery_id']),
            'delivered_at' => $delivery->delivered_at->toISOString(),
            'review_state' => $delivery->review_state,
            'review_due_at' => $delivery->review_due_at?->toISOString(),
            'reviewed_at' => $delivery->reviewed_at?->toISOString(),
            'external_url' => $safeLink ? $url : null,
            'file' => $uploaded ? [
                'name' => $delivery->original_name,
                'mime_type' => $delivery->mime_type,
                'size_bytes' => $delivery->size_bytes,
                'download_path' => route('provider.bookings.deliveries.file', [
                    'booking' => $delivery->booking_id,
                    'delivery' => $delivery->id,
                ], absolute: false),
            ] : null,
        ];
    }
}
