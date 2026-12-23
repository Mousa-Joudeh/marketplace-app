<?php

namespace App\Services\Provider;

use App\Models\BookingMessage;
use App\Models\ProviderProfile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderBookingMessages
{
    public function __construct(
        private ProviderBookingFiles $files,
        private ProviderBookingActivity $activity,
    ) {}

    public function thread(User $owner, string $id, array $filters): LengthAwarePaginator
    {
        return ProviderBookings::find(ProviderCatalog::profile($owner), $id)
            ->participantMessages()->orderBy('created_at')->orderBy('id')
            ->paginate($filters['per_page'] ?? 25)->appends($filters);
    }

    public function send(User $owner, string $id, array $fields): array
    {
        ProviderBookings::find(ProviderCatalog::profile($owner), $id);
        $file = isset($fields['attachment']) ? $this->files->stage($fields['attachment'], 'attachment') : null;
        $created = false;
        try {
            [$message, $created] = ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $fields, $file): array {
                $booking = ProviderBookings::find($profile, $id, lock: true);
                $clientId = strtolower($fields['client_message_id']);
                $replyId = isset($fields['reply_to_message_id'])
                    ? $booking->participantMessages()->findOrFail($fields['reply_to_message_id'])->id
                    : null;
                $body = $fields['body'] ?? null;
                $existing = $booking->messages()->where('sender_id', $owner->id)->where('client_message_id', $clientId)->first();
                if ($existing !== null) {
                    $sameAttachment = $file === null ? $existing->attachment_storage_key === null
                        : $existing->attachment_storage_key !== null
                            && $existing->attachment_original_name === $file['name']
                            && $this->files->matches($existing->attachment_storage_key, $file['key']);
                    abort_unless($existing->body === $body && $existing->reply_to_message_id === $replyId && $sameAttachment,
                        409, 'This client message ID was already used for different content.');

                    return [$existing, false];
                }

                abort_unless(in_array($booking->status, ['pending', 'confirmed'], true), 409, 'This booking is closed to new messages.');

                return [$booking->messages()->forceCreate([
                    'sender_id' => $owner->id,
                    'client_message_id' => $clientId,
                    'body' => $body,
                    'reply_to_message_id' => $replyId,
                    'attachment_storage_key' => $file['key'] ?? null,
                    'attachment_original_name' => $file['name'] ?? null,
                    'attachment_mime_type' => $file['mime'] ?? null,
                    'attachment_size_bytes' => $file['size'] ?? null,
                ]), true];
            });

            return [$message, $created];
        } finally {
            if ($file !== null && ! $created) {
                $this->files->discard($file['key']);
            }
        }
    }

    public function markRead(User $owner, string $id, string $messageId): BookingMessage
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($id, $messageId): BookingMessage {
            $booking = ProviderBookings::find($profile, $id, lock: true);
            $message = $booking->participantMessages()->lockForUpdate()->findOrFail($messageId);
            abort_unless((string) $message->sender_id === (string) $booking->customer_id, 409, 'Only customer messages can be marked read.');
            if ($message->read_at === null) {
                $message->forceFill(['read_at' => CarbonImmutable::now('UTC')])->saveOrFail();
            }

            return $message;
        });
    }

    public function attachment(User $owner, string $id, string $messageId): StreamedResponse
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $messageId): StreamedResponse {
            $message = ProviderBookings::find($profile, $id)->participantMessages()->findOrFail($messageId);
            $response = $this->files->download($message->attachment_storage_key, $message->attachment_original_name);
            $this->activity->record('booking_message.attachment_accessed', $message, $owner->id);

            return $response;
        });
    }
}
