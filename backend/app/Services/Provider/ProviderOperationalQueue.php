<?php

namespace App\Services\Provider;

use App\Models\Booking;
use App\Models\BookingMessage;
use App\Models\ProviderProfile;
use App\Models\Review;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class ProviderOperationalQueue
{
    public const TYPES = ['delivery_overdue', 'delivery_due', 'pending_booking', 'unread_thread', 'unanswered_review'];

    private const LIMIT = 25;

    public function __construct(private ProviderReviews $reviews) {}

    public function items(ProviderProfile $profile, ?string $type = null): array
    {
        $now = CarbonImmutable::now('UTC');
        $items = [];
        foreach ($type === null ? self::TYPES : [$type] as $candidate) {
            $items = [...$items, ...$this->candidates($profile, $candidate, $now, self::LIMIT - count($items))];
            if (count($items) === self::LIMIT) {
                break;
            }
        }

        return $items;
    }

    public function unreadThreads(ProviderProfile $profile): HasMany
    {
        return $profile->bookings()->whereHas('messages', fn (Builder $messages) => $messages
            ->whereColumn('booking_messages.sender_id', 'bookings.customer_id')->whereNull('read_at'));
    }

    private function candidates(ProviderProfile $profile, string $type, CarbonImmutable $now, int $limit): array
    {
        if ($type === 'unanswered_review') {
            return $this->reviews->published($profile)->whereNull('provider_reply')->whereNull('provider_replied_at')
                ->orderBy('created_at')->orderBy('id')->limit($limit)
                ->get(['id', 'booking_id', 'created_at'])
                ->map(fn (Review $review): array => $this->entry(
                    $type, $review->id, $review->booking_id, $review->created_at, '/reviews',
                ))->all();
        }

        $bookings = $profile->bookings()->select(['id', 'created_at', 'delivery_due_at']);
        $time = 'created_at';
        if (in_array($type, ['delivery_overdue', 'delivery_due'], true)) {
            $time = 'delivery_due_at';
            $bookings->where('status', 'confirmed')
                ->whereDoesntHave('deliveries', fn (Builder $delivery) => $delivery->where('delivery_type', 'final'));
            $type === 'delivery_overdue'
                ? $bookings->where('delivery_due_at', '<', $now)
                : $bookings->where('delivery_due_at', '>=', $now)->where('delivery_due_at', '<=', $now->addDays(7));
        } elseif ($type === 'pending_booking') {
            $bookings->where('status', 'pending');
        } else {
            $time = 'first_unread_at';
            $bookings = $this->unreadThreads($profile)->select('id')->addSelect([
                $time => BookingMessage::query()->select('created_at')->whereColumn('booking_id', 'bookings.id')
                    ->whereColumn('sender_id', 'bookings.customer_id')->whereNull('read_at')
                    ->orderBy('created_at')->orderBy('id')->limit(1),
            ])->withCasts([$time => 'datetime']);
        }

        return $bookings->orderBy($time)->orderBy('id')->limit($limit)->get()
            ->map(fn (Booking $booking): array => $this->entry(
                $type, $booking->id, $booking->id, $booking->{$time},
                '/bookings/'.$booking->id.($type === 'unread_thread' ? '/messages' : ''),
            ))->all();
    }

    private function entry(string $type, int $id, int $booking, ?\DateTimeInterface $time, string $path): array
    {
        return [
            'type' => $type,
            'subject_id' => (string) $id,
            'booking_id' => (string) $booking,
            'occurred_or_due_at' => $time === null ? null : CarbonImmutable::instance($time)->utc()->toISOString(),
            'destination' => '/api/provider'.$path,
        ];
    }
}
