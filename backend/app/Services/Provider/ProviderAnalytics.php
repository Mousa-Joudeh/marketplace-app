<?php

namespace App\Services\Provider;

use App\Models\ProviderProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class ProviderAnalytics
{
    public const TIMEZONE = 'Asia/Amman';

    public function __construct(
        private ProviderDashboardRegistry $registry,
        private ProviderFinance $finance,
        private ProviderReviews $reviews,
        private ProviderOperationalQueue $queue,
    ) {}

    public function report(ProviderProfile $profile, array $filters): array
    {
        $today = CarbonImmutable::today(self::TIMEZONE);
        $start = isset($filters['from']) ? CarbonImmutable::parse($filters['from'], self::TIMEZONE) : $today->subDays(29);
        $end = isset($filters['until']) ? CarbonImmutable::parse($filters['until'], self::TIMEZONE) : $today;
        $period = $this->dates($start, $end);
        $days = (int) $start->diffInDays($end) + 1;
        $previous = ($filters['compare'] ?? null) === 'previous'
            ? $this->dates($start->subDays($days), $start->subDay()) : null;
        $kpiIds = array_replace($this->registry->defaults(), $filters)['kpi_ids'] ?? [];
        $chartIds = array_replace($this->registry->defaults(), $filters)['chart_ids'] ?? [];
        $kpis = $this->registry->kpis();
        $charts = $this->registry->charts();
        $results = [];
        $cache = [];
        foreach ($kpiIds as $id) {
            $value = $this->kpi($profile, $id, $period, $cache);
            $results[$id] = ['id' => $id, 'value' => $value];
            if ($previous !== null && $kpis[$id]['supports_comparison']) {
                $previousValue = $this->kpi($profile, $id, $previous, $cache);
                $results[$id]['comparison'] = $this->comparison($value, $previousValue);
            }
        }

        $widgets = [];
        foreach ($chartIds as $id) {
            $widget = ['id' => $id, 'data' => $this->chart($profile, $id, $period, $cache)];
            if ($previous !== null && $charts[$id]['supports_comparison']) {
                $widget['comparison'] = $this->chart($profile, $id, $previous, $cache);
            }
            $widgets[] = $widget;
        }

        return [
            'period' => $period,
            'previous_period' => $previous,
            'timezone' => self::TIMEZONE,
            'settlement_status' => 'unavailable',
            'kpis' => array_values($results),
            'charts' => $widgets,
        ];
    }

    public function bookingsCreated(ProviderProfile $profile, array $period): HasMany
    {
        [$from, $until] = ProviderBookings::utcRange($period);

        return $profile->bookings()->where('created_at', '>=', $from)->where('created_at', '<', $until);
    }

    private function kpi(ProviderProfile $profile, string $id, array $period, array &$results): int|float|string|null
    {
        return match ($id) {
            'bookings_created' => $this->bookingsCreated($profile, $period)->count(),
            'pending_bookings' => $profile->bookings()->where('status', 'pending')->count(),
            'qualifying_bookings' => $this->financeSummary($profile, $period, $results)['booking_count'],
            'booking_value' => $this->financeSummary($profile, $period, $results)['booking_value'],
            'published_reviews' => $this->reviewSummary($profile, $period, $results)['count'],
            'average_rating' => $this->reviewSummary($profile, $period, $results)['average_rating'],
            'unread_threads' => $this->queue->unreadThreads($profile)->count(),
            'upcoming_bookings' => $profile->bookings()->where('status', 'confirmed')->where('starts_at', '>', CarbonImmutable::now('UTC'))->count(),
        };
    }

    private function chart(ProviderProfile $profile, string $id, array $period, array &$results): array
    {
        if ($id === 'rating_distribution') {
            return ['period' => $period, 'points' => $this->reviewSummary($profile, $period, $results)['distribution']];
        }
        if ($id === 'booking_status') {
            $counts = $this->bookingsCreated($profile, $period)->select('status')
                ->selectRaw('COUNT(*) AS total')->groupBy('status')->toBase()->pluck('total', 'status');

            return ['period' => $period, 'points' => array_map(fn (string $status): array => [
                'status' => $status,
                'count' => (int) ($counts[$status] ?? 0),
            ], ProviderDashboardRegistry::STATUSES)];
        }

        $end = CarbonImmutable::parse($period['until'], self::TIMEZONE);
        $start = CarbonImmutable::parse($period['from'], self::TIMEZONE)->max($end->subDays(90));
        $points = [];
        for ($day = $start; $day->lte($end); $day = $day->addDays(7)) {
            $bucket = $this->dates($day, $day->addDays(6)->min($end));
            $points[] = [...$bucket, 'value' => $id === 'bookings_created_trend'
                ? $this->bookingsCreated($profile, $bucket)->count()
                : $this->financeSummary($profile, $bucket, $results)['booking_value']];
        }

        return ['period' => $this->dates($start, $end), 'points' => $points];
    }

    private function comparison(int|float|string|null $value, int|float|string|null $previous): array
    {
        return [
            'previous_value' => $previous,
            'percent_change' => $value === null || $previous === null || (float) $previous === 0.0
                ? null : round(((float) $value - (float) $previous) / (float) $previous * 100, 2),
        ];
    }

    private function dates(CarbonImmutable $from, CarbonImmutable $until): array
    {
        return ['from' => $from->toDateString(), 'until' => $until->toDateString()];
    }

    private function financeSummary(ProviderProfile $profile, array $period, array &$cache): array
    {
        return $cache['finance/'.$period['from'].'/'.$period['until']] ??= $this->finance->summary($profile, $period);
    }

    private function reviewSummary(ProviderProfile $profile, array $period, array &$cache): array
    {
        return $cache['reviews/'.$period['from'].'/'.$period['until']] ??= $this->reviews->summary($this->reviews->published($profile, $period));
    }
}
