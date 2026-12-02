<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class AdminNewBookingsReconciliationTest extends TestCase
{
    use DatabaseTransactions;

    private const ANALYTICS = '/api/admin/analytics?include=new_bookings_comparison';

    private const BOOKINGS = '/api/admin/bookings';

    public function test_reporting_and_booking_filters_require_an_active_admin(): void
    {
        $paths = [self::ANALYTICS, self::BOOKINGS.'?created_from=2026-12-01T00:00:00Z&created_before=2026-12-02T00:00:00Z'];

        foreach ($paths as $path) {
            $this->getJson($path)->assertUnauthorized();
        }

        foreach ([['customer', 'active'], ['provider', 'active'], ['admin', 'suspended']] as [$role, $status]) {
            $this->actingAs(User::factory()->create(compact('role', 'status')));
            foreach ($paths as $path) {
                $this->getJson($path)->assertForbidden();
            }
        }
    }

    public function test_current_previous_and_daily_counts_match_booking_creation_filters(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00 UTC'));
        $this->signIn();
        $attributes = $this->bookingAttributes();
        $prior = $this->booking($attributes, '2026-11-30 21:00:00');
        $this->booking($attributes, '2026-12-01 07:00:00');
        $first = $this->booking($attributes, '2026-12-01 21:00:00', '2027-01-05 12:00:00');
        $second = $this->booking($attributes, '2026-12-02 06:59:59');
        $this->booking($attributes, '2026-12-02 07:00:00', '2026-12-02 08:00:00');

        $report = $this->getJson(self::ANALYTICS.'&date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()
            ->assertJsonPath('totals.new_bookings', 2)
            ->assertJsonPath('daily.0.new_bookings', 2)
            ->assertJsonPath('new_bookings_comparison.as_of', '2026-12-02T07:00:00Z')
            ->assertJsonPath('new_bookings_comparison.current.value', 2)
            ->assertJsonPath('new_bookings_comparison.current.is_partial', true)
            ->assertJsonPath('new_bookings_comparison.previous.value', 1)
            ->assertJsonPath('new_bookings_comparison.previous.filters.created_before', '2026-12-01T07:00:00Z')
            ->assertJsonPath('new_bookings_comparison.absolute_change', 1)
            ->assertJsonPath('new_bookings_comparison.percent_change', 100)
            ->json();

        foreach (['current', 'previous'] as $period) {
            $comparison = $report['new_bookings_comparison'][$period];
            $expected = $period === 'current' ? [$second->id, $first->id] : [$prior->id];
            $response = $this->getJson(self::BOOKINGS.'?'.http_build_query($comparison['filters']))
                ->assertOk()->assertJsonPath('total', count($expected));
            $this->assertSame($expected, array_column($response->json('data'), 'id'));
        }

        $dailyFilters = $report['daily'][0]['new_bookings_filters'];
        $this->assertSame($report['new_bookings_comparison']['current']['filters'], $dailyFilters);
        $this->getJson(self::BOOKINGS.'?'.http_build_query($dailyFilters + ['date_from' => '2027-01-05']))
            ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $first->id);
        $this->getJson(self::BOOKINGS.'?date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()->assertJsonPath('total', 1);

        $this->getJson('/api/admin/analytics?date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()->assertJsonPath('totals.new_bookings', 3)
            ->assertJsonMissingPath('new_bookings_comparison')
            ->assertJsonMissingPath('daily.0.new_bookings_filters');
        $this->getJson('/api/admin/dashboard')
            ->assertOk()->assertJsonStructure(['metrics' => ['bookings'], 'recent_bookings']);
    }

    public function test_completed_period_paginates_stably_and_handles_a_zero_baseline(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 00:00:00 UTC'));
        $this->signIn();
        $attributes = $this->bookingAttributes();
        $ids = [];
        for ($index = 0; $index < 16; $index++) {
            $ids[] = $this->booking($attributes, '2026-12-02 20:59:59')->id;
        }
        $this->booking($attributes, '2026-12-02 21:00:00');

        $report = $this->getJson(self::ANALYTICS.'&date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()->assertJsonPath('new_bookings_comparison.current.value', 16)
            ->assertJsonPath('new_bookings_comparison.current.is_partial', false)
            ->assertJsonPath('new_bookings_comparison.previous.value', 0)
            ->assertJsonPath('new_bookings_comparison.percent_change', null)
            ->assertJsonPath('new_bookings_comparison.comparison_state', 'zero_baseline');
        $path = self::BOOKINGS.'?'.http_build_query($report->json('new_bookings_comparison.current.filters'));
        $firstPage = $this->getJson($path)->assertOk()->assertJsonPath('total', 16)->assertJsonCount(15, 'data');
        $secondPage = $this->getJson($firstPage->json('next_page_url'))->assertOk()
            ->assertJsonPath('total', 16)->assertJsonCount(1, 'data');
        $this->assertSame(array_reverse($ids), array_column([...$firstPage->json('data'), ...$secondPage->json('data')], 'id'));
    }

    public function test_midnight_cutoff_and_range_validation(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-01 21:00:00 UTC'));
        $this->signIn();
        $this->getJson(self::ANALYTICS.'&date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()->assertJsonPath('new_bookings_comparison.current.is_partial', true)
            ->assertJsonPath('new_bookings_comparison.current.value', 0)
            ->assertJsonPath('new_bookings_comparison.previous.value', 0)
            ->assertJsonPath('new_bookings_comparison.current.filters.created_before', '2026-12-01T21:00:00Z');
        $this->getJson(self::ANALYTICS.'&date_from=2026-09-04&date_to=2026-12-02')->assertOk();
        $this->getJson(self::ANALYTICS.'&date_from=2026-09-03&date_to=2026-12-02')->assertUnprocessable();
        $this->getJson(self::ANALYTICS.'&date_from=2026-12-03&date_to=2026-12-03')->assertUnprocessable();
        $this->getJson('/api/admin/analytics?include=unknown')->assertUnprocessable();
        $this->getJson(self::BOOKINGS.'?created_from=2026-12-01T21:00:00Z')->assertUnprocessable();
        $this->getJson(self::BOOKINGS.'?created_from=2026-12-01&created_before=2026-12-02')->assertUnprocessable();
        $this->getJson(self::BOOKINGS.'?created_from=2026-12-02T00:00:00Z&created_before=2026-12-01T00:00:00Z')->assertUnprocessable();
        $this->getJson(self::BOOKINGS.'?created_from=2026-08-01T00:00:00Z&created_before=2026-12-01T00:00:00Z')->assertUnprocessable();
        $this->getJson(self::BOOKINGS.'?created_from=2026-12-01T21:00:00Z&created_before=2026-12-01T21:00:00Z')
            ->assertOk()->assertJsonPath('total', 0);
    }

    public function test_multi_day_comparison_keeps_empty_days_and_reports_a_decline(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 10:00:00 UTC'));
        $this->signIn();
        $this->booking($this->bookingAttributes(), '2026-11-29 21:00:00');

        $report = $this->getJson(self::ANALYTICS.'&date_from=2026-12-01&date_to=2026-12-02')
            ->assertOk()
            ->assertJsonPath('daily.0.new_bookings', 0)
            ->assertJsonPath('daily.1.new_bookings', 0)
            ->assertJsonPath('new_bookings_comparison.current.value', 0)
            ->assertJsonPath('new_bookings_comparison.previous.value', 1)
            ->assertJsonPath('new_bookings_comparison.percent_change', -100);

        $filters = $report->json('daily.1.new_bookings_filters');
        $this->assertSame('2026-12-01T21:00:00Z', $filters['created_from']);
        $this->assertSame('2026-12-02T21:00:00Z', $filters['created_before']);
        $this->getJson(self::BOOKINGS.'?'.http_build_query($filters))->assertOk()->assertJsonPath('total', 0);
    }

    public function test_historical_amman_dst_transition_preserves_daily_and_period_drill_downs(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 10:00:00 UTC'));
        $this->signIn();
        $attributes = $this->bookingAttributes();
        $priorFirst = $this->booking($attributes, '2021-03-23 22:00:00');
        $priorLast = $this->booking($attributes, '2021-03-25 21:59:59');
        $first = $this->booking($attributes, '2021-03-25 22:00:00');
        $lastOnFirstDay = $this->booking($attributes, '2021-03-26 20:59:59');
        $second = $this->booking($attributes, '2021-03-26 21:00:00');
        $this->booking($attributes, '2021-03-27 21:00:00');

        $range = '&date_from=2021-03-26&date_to=2021-03-27';
        $report = $this->getJson(self::ANALYTICS.$range)
            ->assertOk()
            ->assertJsonPath('totals.new_bookings', 3)
            ->assertJsonPath('new_bookings_comparison.current.value', 3)
            ->assertJsonPath('new_bookings_comparison.previous.value', 2)
            ->assertJsonPath('new_bookings_comparison.percent_change', 50)
            ->json();

        $this->assertSame(['2021-03-26', '2021-03-27'], array_column($report['daily'], 'date'));
        $this->assertSame([2, 1], array_column($report['daily'], 'new_bookings'));
        $this->assertSame('2021-03-26T21:00:00Z', $report['daily'][0]['new_bookings_filters']['created_before']);

        $comparison = $report['new_bookings_comparison'];
        foreach ([
            [$report['daily'][0]['new_bookings_filters'], [$lastOnFirstDay->id, $first->id]],
            [$report['daily'][1]['new_bookings_filters'], [$second->id]],
            [$comparison['current']['filters'], [$second->id, $lastOnFirstDay->id, $first->id]],
            [$comparison['previous']['filters'], [$priorLast->id, $priorFirst->id]],
        ] as [$filters, $expected]) {
            $list = $this->getJson(self::BOOKINGS.'?'.http_build_query($filters))
                ->assertOk()->assertJsonPath('total', count($expected));
            $this->assertSame($expected, array_column($list->json('data'), 'id'));
        }

        $this->getJson('/api/admin/analytics?'.ltrim($range, '&'))
            ->assertOk()->assertJsonPath('daily.1.new_bookings', 1)
            ->assertJsonMissingPath('new_bookings_comparison');
    }

    public function test_repeated_amman_midnight_keeps_both_occurrences_on_the_same_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 10:00:00 UTC'));
        $this->signIn();
        $attributes = $this->bookingAttributes();
        $this->booking($attributes, '2021-10-28 20:59:59');
        $first = $this->booking($attributes, '2021-10-28 21:00:00');
        $second = $this->booking($attributes, '2021-10-28 22:00:00');
        $this->booking($attributes, '2021-10-29 22:00:00');

        $report = $this->getJson(self::ANALYTICS.'&date_from=2021-10-28&date_to=2021-10-29')
            ->assertOk()
            ->assertJsonPath('daily.0.new_bookings', 1)
            ->assertJsonPath('daily.1.new_bookings', 2)
            ->assertJsonPath('totals.new_bookings', 3);

        $filters = $report->json('daily.1.new_bookings_filters');
        $this->assertSame('2021-10-28T21:00:00Z', $filters['created_from']);
        $list = $this->getJson(self::BOOKINGS.'?'.http_build_query($filters))
            ->assertOk()->assertJsonPath('total', 2);
        $this->assertSame([$second->id, $first->id], array_column($list->json('data'), 'id'));
    }

    private function signIn(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'active']));
    }

    private function bookingAttributes(): array
    {
        $provider = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider'])->id,
            'display_name' => 'M1 Studio',
            'slug' => 'm1-studio',
            'city' => 'Amman',
            'approval_status' => 'approved',
        ]);
        $provider->save();

        return [
            'customer_id' => User::factory()->create()->id,
            'provider_profile_id' => $provider->id,
            'status' => 'pending',
            'total_amount' => '25.000',
            'subtotal_amount' => '25.000',
            'agreed_scope' => 'Studio booking',
        ];
    }

    private function booking(array $attributes, string $createdAt, ?string $startsAt = null): Booking
    {
        $booking = (new Booking)->forceFill($attributes + [
            'reference' => fake()->unique()->bothify('M1-########'),
            'created_at' => $createdAt,
            'starts_at' => $startsAt,
        ]);
        $booking->save();

        return $booking;
    }
}
