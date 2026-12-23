<?php

namespace App\Services\Provider;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class ProviderBookings
{
    public function __construct(
        private ProviderScheduling $scheduling,
        private ProviderBookingActivity $activity,
    ) {}

    public static function find(ProviderProfile $profile, string $id, bool $lock = false): Booking
    {
        $query = $profile->bookings();
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->findOrFail($id);
    }

    public static function withItems(Booking $booking): Booking
    {
        return $booking->load(['items' => fn ($items) => $items->orderBy('id')->limit(251)]);
    }

    public function filtered(ProviderProfile $profile, array $filters): HasMany
    {
        $bookings = $profile->bookings();
        if (isset($filters['search'])) {
            $literal = addcslashes($filters['search'], '\\%_');
            $bookings->where('reference', 'like', '%'.$literal.'%');
        }
        if (isset($filters['status'])) {
            $bookings->where('status', $filters['status']);
        }
        if (isset($filters['from'])) {
            [$from, $until] = self::utcRange($filters);
            $bookings->where('created_at', '>=', $from)->where('created_at', '<', $until);
        }
        $sort = $filters['sort'] ?? '-created_at';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';

        return $bookings->orderBy(ltrim($sort, '-'), $direction)->orderBy('id', $direction);
    }

    public static function utcRange(array $filters): array
    {
        return [
            CarbonImmutable::parse($filters['from'], 'Asia/Amman')->startOfDay()->utc(),
            CarbonImmutable::parse($filters['until'], 'Asia/Amman')->addDay()->startOfDay()->utc(),
        ];
    }

    public function decide(User $owner, string $id, bool $accept, ?string $reason = null): Booking
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $id, $accept, $reason): Booking {
            $booking = self::find($profile, $id, lock: true);
            abort_unless($booking->status === 'pending', 409, 'The booking is no longer pending.');
            $now = CarbonImmutable::now('UTC');

            if ($accept) {
                abort_unless($booking->payment_due_at === null, 409, 'The booking already has a payment window.');
                $items = $booking->items()->orderBy('id')->limit(251)->lockForUpdate()->get();
                $this->scheduling->confirm($profile, $booking, $items);
                if (str_starts_with($booking->reference, 'req-')) {
                    $booking->forceFill(['payment_due_at' => $now->addMinutes(60)]);
                } else {
                    $booking->forceFill(['status' => 'confirmed', 'confirmed_at' => $now]);
                }
            } else {
                $booking->forceFill(['status' => 'rejected', 'rejected_at' => $now, 'rejection_reason' => $reason]);
            }

            $booking->forceFill(['updated_by' => $owner->id])->saveOrFail();
            $this->activity->record($accept ? 'booking.accepted' : 'booking.rejected', $booking, $owner->id);

            return self::withItems($booking);
        });
    }
}
