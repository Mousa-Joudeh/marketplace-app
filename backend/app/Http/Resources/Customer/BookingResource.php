<?php

namespace App\Http\Resources\Customer;

use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class BookingResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $booking = $this->resource;
        $provider = $booking->providerProfile;
        $detail = $request->routeIs('customer.bookings.show');

        return [
            'id' => (string) $booking->id,
            'project_id' => $booking->project ? (string) $booking->project->id : null,
            ...$booking->only([
                'reference', 'status', 'currency', 'total_amount', 'starts_at', 'ends_at',
                'confirmed_at', 'completed_at', 'cancelled_at', 'rejected_at', 'created_at',
            ]),
            'provider' => $provider === null ? null : [
                'slug' => $provider->slug,
                'display_name' => ProviderProfileSummary::publicText($provider->display_name),
            ],
            $this->mergeWhen($detail, fn () => $booking->only([
                'agreed_scope', 'subtotal_amount', 'discount_amount', 'participant_count',
                'delivery_due_at', 'payment_due_at', 'cancellation_request',
            ])),
        ];
    }
}
