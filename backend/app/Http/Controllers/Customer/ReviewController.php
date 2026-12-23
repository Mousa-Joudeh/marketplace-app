<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\ReviewRequest;
use App\Models\Review;
use App\Services\Provider\ProviderImageStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

final class ReviewController
{
    private const MIME = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];

    public function show(Request $request, string $booking): JsonResponse
    {
        $record = BookingController::owned($request, $booking)->review()->firstOrFail();

        return BookingController::privateJson(['data' => $this->data($record)]);
    }

    public function store(ReviewRequest $request, ProviderImageStorage $images, string $booking): JsonResponse
    {
        BookingController::owned($request, $booking);
        $stored = [];
        $disk = Storage::disk('local');
        try {
            $review = DB::transaction(function () use ($request, $images, $booking, $disk, &$stored): Review {
                $actor = BookingController::lockCustomer($request);
                abort_unless($actor->hasVerifiedEmail(), 403, 'Verify your email to submit a review.');
                $record = BookingController::owned($request, $booking, true);
                abort_unless($record->status === 'completed' && $record->completed_at !== null
                    && ! $record->review()->withTrashed()->exists(), 409, 'This booking is not eligible for a new review.');

                $media = [];
                foreach ($request->file('media', []) as $file) {
                    $image = $images->normalize($file);
                    $id = strtolower((string) Str::ulid());
                    $extension = $image['extension'];
                    $key = 'customer-reviews/'.$record->id.'/'.$id.'.'.$extension;
                    $stored[] = $key;
                    if (! $disk->put($key, $image['bytes'], 'private')) {
                        throw new RuntimeException('Unable to store review media.');
                    }
                    $media[] = ['id' => $id, 'extension' => $extension];
                }

                $created = $record->review()->forceCreate($request->safe()->except('media') + [
                    'status' => 'hidden', 'is_anonymous' => true, 'review_media' => $media,
                ]);
                BookingController::auditDownload('customer.review.submitted', $created, $request);

                return $created;
            });
        } catch (Throwable $error) {
            if ($stored !== []) {
                try {
                    if (! $disk->delete($stored)) {
                        error_log('Unable to clean up a staged review attachment.');
                    }
                } catch (Throwable) {
                    error_log('Unable to clean up a staged review attachment.');
                }
            }

            throw $error;
        }

        return BookingController::privateJson(['data' => $this->data($review)], 201);
    }

    public function ownedMedia(Request $request, string $booking, string $image): StreamedResponse
    {
        $review = BookingController::owned($request, $booking)->review()->firstOrFail();

        return $this->mediaResponse($review, $image);
    }

    private static function mediaIds(Review $review): array
    {
        return array_keys(self::mediaEntries($review));
    }

    private static function mediaEntries(Review $review): array
    {
        $items = [];
        foreach (array_slice($review->review_media ?? [], 0, 3) as $entry) {
            if (is_array($entry) && is_string($entry['id'] ?? null) && preg_match('/\A[0-9a-z]{26}\z/', $entry['id'])
                && is_string($entry['extension'] ?? null) && isset(self::MIME[$entry['extension']])) {
                $items[$entry['id']] = $entry['extension'];
            }
        }

        return $items;
    }

    private function mediaResponse(Review $review, string $id): StreamedResponse
    {
        $extension = self::mediaEntries($review)[$id] ?? null;
        abort_unless($extension !== null, 404);
        $key = 'customer-reviews/'.$review->booking_id.'/'.$id.'.'.$extension;
        $disk = Storage::disk('local');
        abort_unless($disk->fileExists($key), 404);

        return $disk->response($key, 'review-image.'.$extension, [
            'Content-Type' => self::MIME[$extension],
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function data(Review $review): array
    {
        return $review->only(['id', 'rating', 'title', 'comment', 'quality_rating', 'communication_rating',
            'value_rating', 'is_anonymous', 'status', 'created_at']) + [
            'media' => array_map(fn (string $id): string => route('customer.bookings.review.media',
                ['booking' => $review->booking_id, 'image' => $id], absolute: false), self::mediaIds($review)),
        ];
    }
}
