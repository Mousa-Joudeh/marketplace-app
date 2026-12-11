<?php

namespace App\Http\Controllers\Customer;

use App\Models\Booking;
use App\Models\BookingMessage;
use App\Models\ProviderProfile;
use App\Services\Provider\ProviderBookingFiles;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class BookingMessageController
{
    public function index(Request $request, string $booking): JsonResponse
    {
        $filters = BookingController::filters($request);
        $record = BookingController::owned($request, $booking);
        $messages = $this->participants($record)->orderBy('created_at')->orderBy('id')
            ->paginate($filters['per_page'] ?? 25)->withQueryString()
            ->through(fn (BookingMessage $message) => $this->data($message, $request));

        return BookingController::privateJson($messages);
    }

    public function store(Request $request, ProviderBookingFiles $files, string $booking): JsonResponse
    {
        BookingController::owned($request, $booking);
        $fields = BookingController::validateFields($request->all(), [
            'client_message_id' => ['required', 'uuid', 'max:64'],
            'body' => ['required_without:attachment', 'nullable', 'string', 'max:4000'],
            'attachment' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png'])->max(10 * 1024)],
            'reply_to_message_id' => ['nullable', 'integer', 'min:1'],
        ]);
        $file = isset($fields['attachment']) ? $files->stage($fields['attachment'], 'attachment') : null;
        $created = false;

        try {
            [$message, $created] = DB::transaction(function () use ($request, $booking, $fields, $file, $files): array {
                $customer = BookingController::lockCustomer($request);
                $record = BookingController::owned($request, $booking, true);
                $clientId = strtolower($fields['client_message_id']);
                $replyId = isset($fields['reply_to_message_id'])
                    ? $this->participants($record)->findOrFail($fields['reply_to_message_id'], ['booking_messages.id'])->id
                    : null;
                $body = $fields['body'] ?? null;
                $existing = $record->messages()->where('sender_id', $customer->id)
                    ->where('client_message_id', $clientId)->first();

                if ($existing !== null) {
                    $sameFile = $file === null ? $existing->attachment_storage_key === null
                        : $existing->attachment_storage_key !== null && $existing->attachment_original_name === $file['name']
                            && $files->matches($existing->attachment_storage_key, $file['key']);
                    abort_unless($existing->body === $body && (string) $existing->reply_to_message_id === (string) $replyId
                        && $sameFile, 409, 'This client message ID was already used for different content.');

                    return [$existing, false];
                }

                abort_unless(in_array($record->status, ['pending', 'confirmed'], true)
                    && $record->providerProfile()->operational()->exists(), 409, 'This booking is closed to new messages.');

                return [$record->messages()->forceCreate([
                    'sender_id' => $customer->id, 'body' => $body, 'client_message_id' => $clientId,
                    'reply_to_message_id' => $replyId,
                    'attachment_storage_key' => $file['key'] ?? null,
                    'attachment_original_name' => $file['name'] ?? null,
                    'attachment_mime_type' => $file['mime'] ?? null,
                    'attachment_size_bytes' => $file['size'] ?? null,
                ]), true];
            }, 3);
        } finally {
            if ($file !== null && ! $created) {
                $files->discard($file['key']);
            }
        }

        return BookingController::privateJson(['data' => $this->data($message, $request)], $created ? 201 : 200);
    }

    public function markRead(Request $request, string $booking, string $message): JsonResponse
    {
        BookingController::validateFields($request->all(), []);
        $read = DB::transaction(function () use ($request, $booking, $message): BookingMessage {
            $customer = BookingController::lockCustomer($request);
            $record = BookingController::owned($request, $booking, true);
            $incoming = $this->participants($record)->lockForUpdate()->findOrFail($message);
            abort_if((string) $incoming->sender_id === (string) $customer->id, 409, 'Only received messages can be marked as read.');
            if ($incoming->read_at === null) {
                $incoming->forceFill(['read_at' => now('UTC')])->saveOrFail();
            }

            return $incoming;
        }, 3);

        return BookingController::privateJson(['data' => $this->data($read, $request)]);
    }

    public function attachment(Request $request, ProviderBookingFiles $files, string $booking, string $message): StreamedResponse
    {
        return DB::transaction(function () use ($request, $files, $booking, $message): StreamedResponse {
            BookingController::lockCustomer($request);
            $record = BookingController::owned($request, $booking, true);
            $attachment = $this->participants($record)->findOrFail($message);
            $response = $files->download($attachment->attachment_storage_key, $attachment->attachment_original_name);
            BookingController::auditDownload('customer.booking_message.attachment_accessed', $attachment, $request);

            return $response;
        });
    }

    private function participants(Booking $booking): HasMany
    {
        $provider = ProviderProfile::withTrashed()->whereKey($booking->provider_profile_id)->select('user_id');

        return $booking->messages()->where(function ($messages) use ($booking, $provider): void {
            $messages->where('sender_id', $booking->customer_id)->orWhereIn('sender_id', $provider);
        });
    }

    private function data(BookingMessage $message, Request $request): array
    {
        $outgoing = (string) $message->sender_id === (string) $request->user()->id;

        return [
            ...$message->only(['id', 'body', 'reply_to_message_id', 'read_at', 'created_at']),
            'direction' => $outgoing ? 'outgoing' : 'incoming',
            ...($outgoing ? ['client_message_id' => $message->client_message_id] : []),
            'attachment' => $message->attachment_storage_key === null ? null : [
                'name' => $message->attachment_original_name,
                'mime_type' => $message->attachment_mime_type,
                'size_bytes' => $message->attachment_size_bytes,
                'download_path' => route('customer.bookings.messages.attachment', [
                    'booking' => $message->booking_id, 'message' => $message->id,
                ], absolute: false),
            ],
        ];
    }
}
