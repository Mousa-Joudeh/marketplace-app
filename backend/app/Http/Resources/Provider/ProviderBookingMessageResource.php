<?php

namespace App\Http\Resources\Provider;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderBookingMessageResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $message = $this->resource;
        $outgoing = (string) $message->sender_id === (string) $request->user()->id;

        return [
            ...$message->only(['id', 'body', 'reply_to_message_id']),
            'direction' => $outgoing ? 'outgoing' : 'incoming',
            'client_message_id' => $this->when($outgoing, $message->client_message_id),
            'read_at' => $message->read_at?->toISOString(),
            'created_at' => $message->created_at->toISOString(),
            'attachment' => $message->attachment_storage_key === null ? null : [
                'name' => $message->attachment_original_name,
                'mime_type' => $message->attachment_mime_type,
                'size_bytes' => $message->attachment_size_bytes,
                'download_path' => route('provider.bookings.messages.attachment', [
                    'booking' => $message->booking_id,
                    'message' => $message->id,
                ], absolute: false),
            ],
        ];
    }
}
