<?php

namespace Tests\Feature;

use Carbon\CarbonImmutable;
use Database\Seeders\ShowcaseAccountsSeeder;
use Database\Seeders\ShowcaseAnalyticsSeeder;
use Database\Seeders\ShowcaseBookingsSeeder;
use Database\Seeders\ShowcaseCatalogSeeder;
use Database\Seeders\ShowcaseSeeder;
use Database\Seeders\ShowcaseWorkspaceSeeder;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class ShowcaseHistorySeederTest extends TestCase
{
    public function test_history_cohorts_cover_reporting_periods_and_reconcile_hourly_prices(): void
    {
        $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
        $counts = [];
        $periods = array_fill(0, 5, 0);
        $payments = [];
        $refunds = 0;
        foreach (range(1, ShowcaseBookingsSeeder::COUNT) as $number) {
            $row = ShowcaseBookingsSeeder::scenario($anchor, $number);
            $counts[$row['status']] = ($counts[$row['status']] ?? 0) + 1;
            $days = (int) $row['requested_at']->startOfDay()->diffInDays($anchor);
            $periods[match (true) {
                $days <= 7 => 0,
                $days <= 30 => 1,
                $days <= 90 => 2,
                $days <= 180 => 3,
                default => 4,
            }]++;
            $payments[$row['payment'] ?? 'none'] = true;
            if ($row['refund']) {
                self::assertSame('cancelled', $row['status']);
                self::assertSame('paid', $row['payment']);
                $refunds++;
            }
        }

        self::assertSame(['completed' => 6400, 'confirmed' => 1300, 'pending' => 1100, 'cancelled' => 800, 'rejected' => 400], $counts);
        self::assertSame([800, 1900, 1900, 1800, 3600], $periods);
        self::assertSame(400, $refunds);
        self::assertSame(['hourly' => 8500, 'daily' => 500, 'service' => 500, 'package' => 500],
            array_count_values(array_map(ShowcaseBookingsSeeder::rootKind(...), range(1, ShowcaseBookingsSeeder::COUNT))));
        self::assertSame(480, ShowcaseBookingsSeeder::minutesFor((object) ['unit' => 'daily'], true));
        self::assertSame(780, ShowcaseBookingsSeeder::minutesFor((object) ['unit' => 'daily'], false));
        self::assertEqualsCanonicalizing(['paid', 'failed', 'pending', 'none'], array_keys($payments));
        self::assertSame(18333, ShowcaseBookingsSeeder::hourlySubtotal('12.222', 90));
        self::assertSame(6111, ShowcaseBookingsSeeder::hourlySubtotal('12.222', 30));
    }

    public function test_hourly_allocation_respects_owner_and_customer_dates_and_time_conflicts(): void
    {
        $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
        $accounts = collect(iterator_to_array(ShowcaseAccountsSeeder::accounts($anchor), false));
        $profiles = $accounts->whereNotNull('profile')->values();
        $owners = collect(iterator_to_array(ShowcaseCatalogSeeder::inventory($anchor), false))
            ->where('type', 'spaces')->where('desired_status', 'published')
            ->filter(fn ($row) => $row['number'] % 4 !== 0)->groupBy('owner')->map(function ($listings, $owner) use ($profiles) {
                return (object) [
                    'provider_profile_id' => (int) $owner,
                    'created_at' => max($profiles[$owner - 1]['profile']['created_at'], $listings->min('attributes.created_at')),
                    'min_booking_minutes' => 60,
                ];
            })->values();
        $customers = $accounts->where('user.role', 'customer')->where('user.status', 'active')
            ->whereNotNull('user.email_verified_at')->values()->map(fn ($row, $index) => (object) [
                'id' => $index + 1,
                'created_at' => $row['user']['created_at'],
            ]);
        $seeder = new ShowcaseBookingsSeeder;
        $allocate = (new ReflectionMethod($seeder, 'allocate'))->getClosure($seeder);
        $pools = [
            'hourly' => $owners,
            'daily' => $owners->map(fn ($owner) => (object) ((array) $owner + ['unit' => 'daily'])),
            'service' => $owners->map(fn ($owner) => (object) ((array) $owner + ['unit' => 'fixed', 'duration' => 90])),
            'package' => $owners->map(fn ($owner) => (object) ((array) $owner + ['unit' => 'fixed', 'duration' => 120])),
        ];
        $providerDays = [];
        $customerDays = [];
        $recent = [7 => 0, 30 => 0, 90 => 0];
        foreach (range(1, ShowcaseBookingsSeeder::COUNT) as $number) {
            $scenario = ShowcaseBookingsSeeder::scenario($anchor, $number);
            [$space, $customer, $created, $start] = $allocate($pools[ShowcaseBookingsSeeder::rootKind($number)], $customers, $scenario, $number, $anchor, $providerDays, $customerDays);
            foreach (array_keys($recent) as $days) {
                if ($created >= $anchor->subDays($days)) {
                    $recent[$days]++;
                }
            }
            self::assertTrue($space->created_at <= $created && $customer->created_at <= $created && $created < $start);
            if ($scenario['upcoming']) {
                self::assertTrue($start > $anchor);
                self::assertSame(2, $start->setTimezone('Asia/Amman')->dayOfWeekIso);
            } elseif ($scenario['status'] === 'completed') {
                self::assertTrue($start->addMinutes(ShowcaseBookingsSeeder::minutesFor($space, false))->addDays(3) <= $anchor);
            }
        }
        self::assertCount(ShowcaseBookingsSeeder::COUNT, $customerDays);
        self::assertGreaterThanOrEqual(690, $recent[7]);
        self::assertGreaterThanOrEqual(2500, $recent[30]);
        self::assertGreaterThanOrEqual(4300, $recent[90]);
    }

    public function test_paid_reporting_records_keep_supported_plan_names_and_bounded_dates(): void
    {
        $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
        $registered = $anchor->subYear();
        $rows = array_map(fn ($i) => ShowcaseAnalyticsSeeder::paidSnapshot($anchor, $registered, $i), range(0, 107));
        self::assertEqualsCanonicalizing(['studio', 'creator'], array_unique(array_column($rows, 'plan_code')));
        self::assertEqualsCanonicalizing(['yearly', 'monthly'], array_unique(array_column($rows, 'billing_interval')));
        self::assertEqualsCanonicalizing(['active', 'expired', 'cancelled'], array_unique(array_column($rows, 'status')));
        foreach ($rows as $row) {
            self::assertTrue($registered <= $row['starts_at'] && $row['ends_at'] > $row['starts_at']);
            self::assertSame('JOD', $row['currency']);
            self::assertGreaterThan(0, $row['price_amount']);
            if ($row['renewal_cancelled_at']) {
                self::assertTrue($row['renewal_cancelled_at'] <= $anchor && $row['renewal_cancelled_at'] < $row['ends_at']);
                self::assertFalse($row['auto_renew']);
            }
        }
    }

    public function test_visits_cover_the_eight_year_window_and_history_seeders_cannot_override_the_guard(): void
    {
        $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
        self::assertTrue(ShowcaseAnalyticsSeeder::visitDate($anchor, 1, 100000) >= $anchor->subDays(7));
        self::assertTrue(ShowcaseAnalyticsSeeder::visitDate($anchor, 35000, 100000) >= $anchor->subDays(90));
        $oldest = $anchor;
        for ($number = 70001; $number <= 100000; $number += 11) {
            $oldest = min($oldest, ShowcaseAnalyticsSeeder::visitDate($anchor, $number, 100000));
        }
        self::assertTrue($oldest <= $anchor->subYears(7) && $oldest >= $anchor->subYears(8));

        foreach ([ShowcaseBookingsSeeder::class, ShowcaseWorkspaceSeeder::class, ShowcaseAnalyticsSeeder::class] as $class) {
            $run = new ReflectionMethod($class, 'run');
            self::assertTrue($run->isFinal());
            self::assertSame(ShowcaseSeeder::class, $run->getDeclaringClass()->getName());
        }
    }
}
