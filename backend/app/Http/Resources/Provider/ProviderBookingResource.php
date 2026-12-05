<?php

namespace App\Http\Resources\Provider;

use App\Models\BookingItem;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderBookingResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $booking = $this->resource;
        $data = [
            ...$booking->only(['id', 'reference', 'status', 'currency', 'total_amount']),
            'starts_at' => $booking->starts_at?->toISOString(),
            'ends_at' => $booking->ends_at?->toISOString(),
            'created_at' => $booking->created_at->toISOString(),
            'confirmed_at' => $booking->confirmed_at?->toISOString(),
            'completed_at' => $booking->completed_at?->toISOString(),
            'cancelled_at' => $booking->cancelled_at?->toISOString(),
            'rejected_at' => $booking->rejected_at?->toISOString(),
            'delivery_due_at' => $booking->delivery_due_at?->toISOString(),
            'payment_due_at' => $booking->payment_due_at?->toISOString(),
        ];
        if ($booking->relationLoaded('items')) {
            $data += [
                ...$booking->only(['subtotal_amount', 'discount_amount', 'agreed_scope', 'participant_count', 'rejection_reason']),
                'items_truncated' => $booking->items->count() > 250,
                'items' => $booking->items->take(250)->map(fn (BookingItem $item) => [
                    ...$item->only([
                        'id', 'space_id', 'service_id', 'package_id', 'equipment_id', 'parent_booking_item_id',
                        'item_role', 'title_snapshot', 'quantity', 'unit_price', 'pricing_unit_snapshot',
                        'billable_minutes', 'line_total_amount',
                    ]),
                    'starts_at' => $item->starts_at?->toISOString(),
                    'ends_at' => $item->ends_at?->toISOString(),
                ]),
            ];
        }

        return $data;
    }
}
