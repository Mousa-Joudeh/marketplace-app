<?php

namespace App\Services\Admin;

use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

class MarketplacePerformanceQuery
{
    public const CUSTOMER_METRICS = ['new_customer_accounts', 'booking_customers', 'returning_customers'];

    public const PROVIDER_PERIOD_METRICS = ['new_provider_profiles', 'providers_receiving_bookings'];

    public const PROVIDER_SNAPSHOT_METRICS = ['approved_active_providers', 'providers_without_published_listings'];

    public const CATALOG_MODELS = ['spaces' => Space::class, 'services' => Service::class, 'packages' => Package::class];

    public const SUPPLY_METRICS = [
        'spaces' => 'eligible_published_spaces',
        'services' => 'eligible_published_services',
        'packages' => 'eligible_published_packages',
    ];

    public const ELIGIBLE_PUBLISHED = 'eligible_published';

    private ?bool $utcSession = null;

    public function customers(Builder $users, string $metric, BookingCreationWindow $window): Builder
    {
        $users->where('users.role', 'customer');

        return match ($metric) {
            'new_customer_accounts' => $this->createdIn($users, 'users.created_at', $window),
            'booking_customers' => $this->withBookingsIn($users, $window),
            'returning_customers' => $this->withBookingsIn($users, $window)->whereHas(
                'bookings', fn (Builder $bookings) => $bookings->where('bookings.created_at', '<', $window->from->utc()),
            ),
        };
    }

    public function providers(Builder $profiles, string $metric, ?BookingCreationWindow $window): Builder
    {
        return match ($metric) {
            'new_provider_profiles' => $this->createdIn($profiles, 'provider_profiles.created_at', $window),
            'providers_receiving_bookings' => $this->withBookingsIn($profiles, $window),
            'approved_active_providers' => $this->approvedAndActive($profiles),
            'providers_without_published_listings' => $this->withoutPublishedListings($this->approvedAndActive($profiles)),
        };
    }

    public function eligibleListings(Builder $listings): Builder
    {
        return $this->published($listings)
            ->whereHas('providerProfile', fn (Builder $profiles) => $this->approvedAndActive($profiles))
            ->whereHas('category', fn (Builder $categories) => $categories->where('is_active', true));
    }

    public function report(ReportingPeriod $period): array
    {
        $current = $period->currentWindow();
        $previous = $period->previousWindow();
        $daily = $this->dailyGrowth($period);
        $metrics = [];

        foreach ([...self::CUSTOMER_METRICS, ...self::PROVIDER_PERIOD_METRICS] as $id) {
            $value = in_array($id, ['new_customer_accounts', 'new_provider_profiles'], true)
                ? array_sum(array_map(fn (array $row): int => $row[$id]['value'], $daily))
                : $this->periodCount($id, $current);
            $priorValue = $this->periodCount($id, $previous);
            $change = $value - $priorValue;

            $metrics[$id] = [
                'availability' => 'available',
                'current' => ['value' => $value, 'filters' => $this->filters($id, $current)],
                'previous' => ['value' => $priorValue, 'filters' => $this->filters($id, $previous)],
                'absolute_change' => $change,
                'percent_change' => $priorValue === 0 ? null : round(100 * $change / $priorValue, 2),
            ];
        }

        $snapshot = [];
        foreach ([...self::PROVIDER_SNAPSHOT_METRICS, ...array_values(self::SUPPLY_METRICS)] as $id) {
            $snapshot[$id] = $this->snapshotMetric($id);
        }

        return [
            'as_of' => $period->asOf->utc()->format(BookingCreationWindow::FILTER_FORMAT),
            'timezone' => BookingCreationWindow::TIMEZONE,
            'date_from' => $period->start->toDateString(),
            'date_to' => $period->end->toDateString(),
            'is_partial' => $period->isPartial,
            'population_note' => 'Period metrics use current non-deleted customer accounts and provider profiles. Soft deletion or a change to the customer role can change earlier totals. Snapshot metrics reflect current eligibility and publication status, independent of the selected period.',
            'period' => $metrics,
            'daily' => $daily,
            'snapshot' => $snapshot,
        ];
    }

    public function snapshotMetric(string $id): array
    {
        $type = array_search($id, self::SUPPLY_METRICS, true);
        if ($type !== false) {
            return [
                'availability' => 'available',
                'value' => $this->eligibleListings(self::CATALOG_MODELS[$type]::query())->count(),
                'filters' => ['eligibility' => self::ELIGIBLE_PUBLISHED],
            ];
        }

        return [
            'availability' => 'available',
            'value' => $this->providers(ProviderProfile::query(), $id, null)->count(),
            'filters' => ['marketplace_metric' => $id],
        ];
    }

    public function periodCount(string $id, BookingCreationWindow $window): int
    {
        return in_array($id, self::CUSTOMER_METRICS, true)
            ? $this->customers(User::query(), $id, $window)->count()
            : $this->providers(ProviderProfile::query(), $id, $window)->count();
    }

    private function dailyGrowth(ReportingPeriod $period): array
    {
        $days = $period->days();
        $current = $period->currentWindow();
        $customers = $this->growthCounts('new_customer_accounts', $current, $days);
        $providers = $this->growthCounts('new_provider_profiles', $current, $days);

        return array_map(function (CarbonImmutable $day) use ($customers, $providers, $period): array {
            $date = $day->toDateString();
            $window = $period->dayWindow($day);

            return [
                'date' => $date,
                'new_customer_accounts' => ['value' => (int) ($customers[$date] ?? 0), 'filters' => $this->filters('new_customer_accounts', $window)],
                'new_provider_profiles' => ['value' => (int) ($providers[$date] ?? 0), 'filters' => $this->filters('new_provider_profiles', $window)],
            ];
        }, $days);
    }

    public function growthCounts(string $id, BookingCreationWindow $window, array $days): array
    {
        return $id === 'new_customer_accounts'
            ? $this->dailyCreationCounts($this->customers(User::query(), $id, $window), 'users.created_at', $days)
            : $this->dailyCreationCounts($this->providers(ProviderProfile::query(), $id, $window), 'provider_profiles.created_at', $days);
    }

    /** @param list<CarbonImmutable> $days */
    private function dailyCreationCounts(Builder $query, string $column, array $days): array
    {
        $expression = $this->timestampExpression($query, $column);
        $cases = [];
        $bindings = [];
        foreach ($days as $day) {
            $cases[] = "WHEN {$expression} < ? THEN ?";
            $bindings[] = $this->timestampBinding(ReportingPeriod::localBoundary($day->addDay()));
            $bindings[] = $day->toDateString();
        }

        return $query->selectRaw('CASE '.implode(' ', $cases).' END AS local_date, COUNT(*) AS total', $bindings)
            ->groupBy('local_date')->pluck('total', 'local_date')->all();
    }

    private function createdIn(Builder $query, string $column, BookingCreationWindow $window): Builder
    {
        $expression = $this->timestampExpression($query, $column);

        return $query->whereRaw("{$expression} >= ? and {$expression} < ?", [
            $this->timestampBinding($window->from), $this->timestampBinding($window->until),
        ]);
    }

    private function timestampExpression(Builder $query, string $column): string
    {
        // SYSTEM may have a non-UTC offset. Only an explicitly UTC session can compare raw TIMESTAMPs.
        $this->utcSession ??= in_array($query->getConnection()->selectOne('SELECT @@session.time_zone AS timezone')->timezone, [
            '+00:00', 'UTC', 'Etc/UTC',
        ], true);

        return $this->utcSession ? $column : "UNIX_TIMESTAMP({$column})";
    }

    private function timestampBinding(CarbonImmutable $time): string|int
    {
        return $this->utcSession ? $time->utc()->toDateTimeString() : $time->getTimestamp();
    }

    private function withBookingsIn(Builder $participants, BookingCreationWindow $window): Builder
    {
        return $participants->whereHas('bookings', fn (Builder $bookings) => $window->apply($bookings));
    }

    private function approvedAndActive(Builder $profiles): Builder
    {
        return $profiles->where('approval_status', 'approved')
            ->whereHas('user', fn (Builder $users) => $users->where('role', 'provider')->where('status', 'active'));
    }

    private function withoutPublishedListings(Builder $profiles): Builder
    {
        foreach (array_keys(self::CATALOG_MODELS) as $relation) {
            $profiles->whereDoesntHave($relation, $this->published(...));
        }

        return $profiles;
    }

    private function published(Builder $listings): Builder
    {
        return $listings->where('status', 'published');
    }

    public function filters(string $id, BookingCreationWindow $window): array
    {
        return [
            'marketplace_metric' => $id,
            'period_from' => $window->from->utc()->format(BookingCreationWindow::FILTER_FORMAT),
            'period_before' => $window->until->utc()->format(BookingCreationWindow::FILTER_FORMAT),
        ];
    }
}
