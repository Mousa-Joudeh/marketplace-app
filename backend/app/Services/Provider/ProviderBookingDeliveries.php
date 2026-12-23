<?php

namespace App\Services\Provider;

use App\Models\Booking;
use App\Models\BookingDelivery;
use App\Models\ProviderProfile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderBookingDeliveries
{
    public function __construct(
        private ProviderBookingFiles $files,
        private ProviderBookingActivity $activity,
    ) {}

    public function listing(User $owner, string $id, array $filters): LengthAwarePaginator
    {
        return ProviderBookings::find(ProviderCatalog::profile($owner), $id)
            ->deliveries()->orderByDesc('delivered_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 25)->appends($filters);
    }

    public function find(User $owner, string $id, string $deliveryId): BookingDelivery
    {
        return ProviderBookings::find(ProviderCatalog::profile($owner), $id)->deliveries()->findOrFail($deliveryId);
    }

    public function create(User $owner, string $id, array $fields): BookingDelivery
    {
        $booking = ProviderBookings::find(ProviderCatalog::profile($owner), $id);
        $this->assertAcceptsDelivery($booking);
        $file = isset($fields['file']) ? $this->files->stage($fields['file'], 'file') : null;
        $created = false;
        try {
            $delivery = ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $fields, $file): BookingDelivery {
                $booking = ProviderBookings::find($profile, $id, lock: true);
                $this->assertAcceptsDelivery($booking);
                $previous = isset($fields['previous_delivery_id'])
                    ? $booking->deliveries()->findOrFail($fields['previous_delivery_id'])
                    : null;
                abort_if($previous?->review_state === 'approved', 409, 'An approved delivery cannot be superseded.');
                $itemId = isset($fields['booking_item_id'])
                    ? $booking->items()->findOrFail($fields['booking_item_id'])->id
                    : $previous?->booking_item_id;
                if ($previous === null) {
                    abort_if($booking->deliveries()->where('booking_item_id', $itemId)->exists(),
                        409, 'An existing delivery requires a version reference.');
                }
                if ($previous !== null) {
                    abort_if($previous->booking_item_id !== $itemId || $previous->nextDeliveries()->exists()
                        || ($previous->delivery_type === 'final' && $fields['delivery_type'] === 'draft'),
                        409, 'This delivery cannot be appended to the selected version.');
                }

                $delivery = $booking->deliveries()->forceCreate([
                    'title' => $fields['title'],
                    'notes' => $fields['notes'] ?? null,
                    'delivery_type' => $fields['delivery_type'],
                    'source_type' => $file === null ? 'external_link' : 'upload',
                    'file_reference' => $file['key'] ?? $fields['external_url'],
                    'original_name' => $file['name'] ?? null,
                    'mime_type' => $file['mime'] ?? null,
                    'size_bytes' => $file['size'] ?? null,
                    'booking_item_id' => $itemId,
                    'previous_delivery_id' => $previous?->id,
                    'delivered_at' => CarbonImmutable::now('UTC'),
                    'delivered_by_user_id' => $owner->id,
                ]);
                $this->activity->record('booking_delivery.created', $delivery, $owner->id);

                return $delivery;
            });
            $created = true;

            return $delivery;
        } finally {
            if ($file !== null && ! $created) {
                $this->files->discard($file['key']);
            }
        }
    }

    private function assertAcceptsDelivery(Booking $booking): void
    {
        abort_unless($booking->status === 'confirmed', 409, 'Only confirmed bookings can receive deliveries.');
        abort_if(($booking->cancellation_request['state'] ?? null) === 'pending', 409,
            'A delivery cannot be submitted while cancellation is pending.');
    }

    public function download(User $owner, string $id, string $deliveryId): StreamedResponse
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $deliveryId): StreamedResponse {
            $delivery = ProviderBookings::find($profile, $id)->deliveries()->findOrFail($deliveryId);
            abort_unless($delivery->source_type === 'upload', 404);
            $response = $this->files->download($delivery->file_reference, $delivery->original_name);
            $this->activity->record('booking_delivery.file_accessed', $delivery, $owner->id);

            return $response;
        });
    }
}
