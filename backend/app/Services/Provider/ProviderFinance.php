<?php

namespace App\Services\Provider;

use App\Models\ProviderProfile;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class ProviderFinance
{
    public function bookings(ProviderProfile $profile, array $filters): HasMany
    {
        [$from, $until] = ProviderBookings::utcRange($filters);

        return $profile->bookings()
            ->where('currency', 'JOD')
            ->whereIn('status', ['confirmed', 'completed'])
            ->where('confirmed_at', '>=', $from)
            ->where('confirmed_at', '<', $until);
    }

    public function summary(ProviderProfile $profile, array $filters): array
    {
        $bookings = $this->bookings($profile, $filters);
        $totals = ProviderProfile::query()->withCount(['bookings as booking_count' => fn ($query) => $query->mergeConstraintsFrom($bookings->getQuery())])
            ->withSum(['bookings as booking_value' => fn ($query) => $query->mergeConstraintsFrom($bookings->getQuery())], 'total_amount')->findOrFail($profile->id);
        $value = (string) ($totals->booking_value ?? '0');
        [$whole, $fraction] = array_pad(explode('.', $value, 2), 2, '');

        return [
            'from' => $filters['from'],
            'until' => $filters['until'],
            'timezone' => 'Asia/Amman',
            'currency' => 'JOD',
            'booking_count' => (int) $totals->booking_count,
            'booking_value' => $whole.'.'.str_pad($fraction, 3, '0'),
            'settlement_status' => 'unavailable',
        ];
    }
}
