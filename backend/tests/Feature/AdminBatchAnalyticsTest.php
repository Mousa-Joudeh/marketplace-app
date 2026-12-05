<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\AnalyticsReport;
use App\Services\Admin\ChartRegistry;
use App\Services\Admin\KpiRegistry;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Testing\TestResponse;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class AdminBatchAnalyticsTest extends TestCase
{
    use DatabaseTransactions;

    private const ENDPOINT = '/api/admin/analytics/batch';

    public function test_requires_an_active_admin_and_validates_selections_and_dates(): void
    {
        $this->requestBatch(['kpi_ids' => ['new_bookings']])->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'customer', 'status' => 'active']));
        $this->requestBatch(['kpi_ids' => ['new_bookings']])->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'suspended']));
        $this->requestBatch(['kpi_ids' => ['new_bookings']])->assertForbidden();
        $this->signIn();
        $this->travelTo(CarbonImmutable::parse('2026-12-02 10:00:00 UTC'));

        foreach ([
            [],
            ['kpi_ids' => ['new_bookings', 'new_bookings']],
            ['kpi_ids' => ['unsupported_financial_metric']],
            ['kpi_ids' => [1 => 'new_bookings']],
            ['kpi_ids' => array_slice(array_column(app(KpiRegistry::class)->all(), 'id'), 0, 9)],
            ['chart_ids' => array_slice(array_column(app(ChartRegistry::class)->all(), 'id'), 0, 5)],
            ['chart_ids' => ['new_bookings_trend', 'new_bookings_trend']],
            ['explorer_chart_id' => 'unknown'],
            ['date_from' => '2026-12-01'],
            ['date_from' => '2026-09-03', 'date_to' => '2026-12-02'],
            ['date_from' => '2026-12-03', 'date_to' => '2026-12-03'],
            ['compare' => 'true'],
            ['include_kpi_trends' => 'true'],
            ['unexpected' => str_repeat('a', 2049)],
        ] as $selection) {
            $this->requestBatch($selection === [] ? [] : $selection + ['kpi_ids' => ['new_bookings']])
                ->assertUnprocessable();
        }

        $this->getJson(self::ENDPOINT.'?kpi_ids[]=new_bookings&date_from=invalid&date_to=invalid&'.str_repeat('&', 2049))
            ->assertUnprocessable()->assertJsonValidationErrors('selection');

        $this->json('GET', self::ENDPOINT.'?kpi_ids[]=new_bookings&date_from=2000-01-01&date_to=2026-12-02', [
            'date_from' => '2026-12-02', 'date_to' => '2026-12-02',
        ])->assertUnprocessable()->assertJsonValidationErrors('date_to');
    }

    public function test_largest_encoded_selection_and_all_registry_items_are_resolvable(): void
    {
        $this->signIn();
        $kpis = array_column(app(KpiRegistry::class)->all(), 'id');
        $charts = array_column(app(ChartRegistry::class)->all(), 'id');
        $byLength = fn (string $a, string $b): int => strlen($b) <=> strlen($a);
        usort($kpis, $byLength);
        usort($charts, $byLength);
        $selection = [
            'kpi_ids' => array_slice($kpis, 0, 8),
            'chart_ids' => array_slice($charts, 0, 4),
            'explorer_chart_id' => $charts[4],
            'date_from' => '2021-10-28',
            'date_to' => '2021-11-01',
            'compare' => '1',
        ];
        $this->assertLessThan(2048, strlen(http_build_query($selection)));
        $response = $this->requestBatch($selection)->assertOk()->assertJsonCount(8, 'kpis')->assertJsonCount(5, 'charts');
        $this->assertResolvable($response->json());
        $this->assertResolvable($this->requestBatch([
            'kpi_ids' => array_slice($kpis, 8, 8), 'chart_ids' => array_slice($charts, 5, 4), 'explorer_chart_id' => $charts[9],
        ])->assertOk()->json());
        foreach (array_chunk(array_slice($kpis, 16), 8) as $remaining) {
            $this->assertResolvable($this->requestBatch(['kpi_ids' => $remaining])->assertOk()->json());
        }
    }

    public function test_reuses_requested_dependencies_and_skips_comparison_sql(): void
    {
        $this->signIn();
        DB::enableQueryLog();
        $this->requestBatch(['kpi_ids' => ['new_bookings'], 'compare' => '0'])
            ->assertOk()->assertJsonPath('kpis.new_bookings.comparison', null);
        $this->assertCount(1, DB::getQueryLog());
        DB::flushQueryLog();

        $request = [
            'kpi_ids' => ['new_bookings'],
            'chart_ids' => ['new_bookings_trend'],
            'explorer_chart_id' => 'new_bookings_trend',
        ];
        $this->requestBatch($request + ['compare' => '0'])->assertOk()
            ->assertJsonCount(1, 'charts')->assertJsonPath('charts.new_bookings_trend.series.0.previous', null);
        $this->assertCount(1, DB::getQueryLog());
        DB::flushQueryLog();

        $this->requestBatch($request)->assertOk()
            ->assertJsonPath('charts.new_bookings_trend.series.0.previous.state', 'available');
        $this->assertCount(2, DB::getQueryLog());
        DB::disableQueryLog();
    }

    public function test_historical_dst_series_match_legacy_kpi_and_booking_drill_downs(): void
    {
        $this->signIn();
        $attributes = $this->bookingAttributes();
        foreach (['2021-10-28 20:59:59', '2021-10-28 21:00:00', '2021-10-29 21:59:59', '2021-10-29 22:00:00'] as $created) {
            $this->createBooking($attributes, $created);
        }
        $dates = ['date_from' => '2021-10-29', 'date_to' => '2021-10-30'];
        $legacy = $this->getJson('/api/admin/analytics?'.http_build_query($dates + ['include' => 'new_bookings_comparison']))
            ->assertOk()->json();
        $batch = $this->requestBatch($dates + ['kpi_ids' => ['new_bookings'], 'explorer_chart_id' => 'new_bookings_trend'])
            ->assertOk()->json();

        $series = $batch['charts']['new_bookings_trend']['series'][0];
        $kpi = $batch['kpis']['new_bookings'];
        $this->assertSame(3, $kpi['value']);
        $this->assertSame([2, 1], array_column($series['points'], 'value'));
        $this->assertSame($legacy['new_bookings_comparison']['previous']['value'], $kpi['comparison']['value']);
        $this->assertSame($legacy['new_bookings_comparison']['current']['filters'], $kpi['drill_down']['filters']);

        foreach ([...$series['points'], ...$series['previous']['points'], $kpi, $kpi['comparison']] as $reading) {
            $this->getJson('/api/admin/bookings?'.http_build_query($reading['drill_down']['filters']))
                ->assertOk()->assertJsonPath('total', $reading['value']);
        }
    }

    public function test_partial_day_cutoffs_and_snapshot_drill_down_share_as_of(): void
    {
        $this->signIn();
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00 UTC'));
        $attributes = $this->bookingAttributes();
        $this->createBooking($attributes, '2026-12-01 06:59:59', '2026-12-02 06:59:59');
        $this->createBooking($attributes, '2026-12-01 07:00:00', '2026-12-02 07:00:00');
        $this->createBooking($attributes, '2026-12-02 06:59:59', '2026-12-03 07:00:00');
        $this->createBooking($attributes, '2026-12-02 07:00:00', '2026-12-03 07:00:01');

        $batch = $this->requestBatch([
            'date_from' => '2026-12-02', 'date_to' => '2026-12-02',
            'kpi_ids' => ['new_bookings', 'bookings_total', 'pending_bookings', 'upcoming_pending_bookings', 'past_start_pending_bookings'],
            'chart_ids' => ['booking_status_distribution', 'new_bookings_trend'],
        ])->assertOk()
            ->assertJsonPath('as_of', '2026-12-02T07:00:00Z')
            ->assertJsonPath('period.is_partial', true)
            ->assertJsonPath('period.previous.is_partial', true)
            ->assertJsonPath('kpis.new_bookings.value', 1)
            ->assertJsonPath('kpis.new_bookings.comparison.value', 1)
            ->assertJsonPath('kpis.bookings_total.value', 4)
            ->assertJsonPath('kpis.pending_bookings.value', 4)
            ->assertJsonPath('kpis.upcoming_pending_bookings.value', 2)
            ->assertJsonPath('kpis.past_start_pending_bookings.value', 1)
            ->assertJsonPath('kpis.upcoming_pending_bookings.comparison', null)
            ->assertJsonPath('kpis.upcoming_pending_bookings.drill_down.filters.pending_as_of', '2026-12-02T07:00:00Z')
            ->assertJsonPath('charts.booking_status_distribution.series.0.previous', null)
            ->assertJsonPath('charts.booking_status_distribution.series.0.points.0.value', 4)
            ->assertJsonPath('charts.new_bookings_trend.series.0.previous.points.0.drill_down.filters.created_before', '2026-12-01T07:00:00Z')
            ->json();

        foreach (['upcoming_pending_bookings', 'past_start_pending_bookings'] as $id) {
            $reading = $batch['kpis'][$id];
            $this->getJson('/api/admin/bookings?'.http_build_query($reading['drill_down']['filters']))
                ->assertOk()->assertJsonPath('total', $reading['value']);
        }
    }

    public function test_opt_in_trends_preserve_widget_slots_and_share_series(): void
    {
        $this->signIn();
        $definitions = app(KpiRegistry::class)->all();
        $eligible = array_filter($definitions, fn (array $kpi): bool => $kpi['featured_eligible']);
        $this->assertCount(24, $definitions);
        $this->assertSame([
            'new_bookings' => 'new_bookings_trend',
            'ai_sessions' => 'ai_sessions_trend',
            'new_customer_accounts' => 'customer_growth_trend',
            'new_provider_profiles' => 'provider_growth_trend',
            'new_ai_users' => 'ai_user_adoption_trend',
        ], array_column($eligible, 'trend_chart_id', 'id'));

        $selection = [
            'kpi_ids' => ['new_bookings', 'ai_sessions', 'new_customer_accounts', 'new_provider_profiles', 'new_ai_users', 'bookings_total'],
            'chart_ids' => ['new_bookings_trend', 'booking_status_distribution', 'marketplace_supply_distribution', 'ai_sessions_by_tool'],
            'explorer_chart_id' => 'customer_growth_trend',
            'compare' => '0',
        ];
        $this->requestBatch($selection)->assertOk()->assertJsonMissingPath('kpi_trends');
        $this->requestBatch($selection + ['include_kpi_trends' => '1'])
            ->assertOk()->assertJsonCount(5, 'charts')->assertJsonCount(3, 'kpi_trends')
            ->assertJsonPath('kpi_trends.ai_user_adoption_trend.series.0.metric_id', 'new_ai_users')
            ->assertJsonPath('kpi_trends.ai_sessions_trend.series.0.previous', null)
            ->assertJsonMissingPath('kpi_trends.new_bookings_trend')
            ->assertJsonMissingPath('kpi_trends.customer_growth_trend');
    }

    public function test_heatmap_counts_match_kpi_and_daily_trend_across_an_offset_change(): void
    {
        $this->signIn();
        $attributes = $this->bookingAttributes();
        foreach (['2021-10-28 20:59:59', '2021-10-28 21:00:00', '2021-10-28 21:59:59', '2021-10-28 22:00:00', '2021-10-29 21:59:59', '2021-10-29 22:00:00'] as $created) {
            $this->createBooking($attributes, $created, '2021-11-03 12:00:00');
        }
        DB::enableQueryLog();
        try {
            $result = $this->requestBatch([
                'date_from' => '2021-10-29', 'date_to' => '2021-10-29',
                'kpi_ids' => ['new_bookings'], 'chart_ids' => ['booking_creation_heatmap'],
                'include_kpi_trends' => '1',
            ])->assertOk()->json();
            $this->assertCount(2, DB::getQueryLog(), 'One aggregation per period serves the heatmap, trend, and KPI.');
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }

        $series = $result['charts']['booking_creation_heatmap']['series'][0];
        $cells = array_column($series['points'], null, 'key');
        $this->assertCount(168, $cells);
        $this->assertSame(7200, $cells['5-00']['observed_seconds']);
        $this->assertSame(3, $cells['5-00']['value']);
        $this->assertSame(1, $cells['5-23']['value']);
        $this->assertSame(0, $cells['5-01']['value']);
        $this->assertNull($cells['6-00']['value']);
        $this->assertSame(0, $cells['6-00']['observed_seconds']);
        $this->assertSame(4, $result['kpis']['new_bookings']['value']);
        $this->assertSame(4, array_sum(array_column($cells, 'value')));
        $this->assertSame(4, $result['kpi_trends']['new_bookings_trend']['series'][0]['points'][0]['value']);
        $this->assertSame(1, $result['kpis']['new_bookings']['comparison']['value']);
        $this->assertSame(1, array_sum(array_column($series['previous']['points'], 'value')));
    }

    public function test_heatmap_leaves_the_skipped_local_hour_unobserved(): void
    {
        $this->signIn();
        $attributes = $this->bookingAttributes();
        $this->createBooking($attributes, '2021-03-25 21:59:59');
        $this->createBooking($attributes, '2021-03-25 22:00:00');

        $result = $this->requestBatch([
            'date_from' => '2021-03-26', 'date_to' => '2021-03-26',
            'kpi_ids' => ['new_bookings'], 'chart_ids' => ['booking_creation_heatmap'], 'compare' => '0',
        ])->assertOk()->assertJsonPath('kpis.new_bookings.value', 1)
            ->assertJsonPath('charts.booking_creation_heatmap.series.0.previous', null)->json();

        $cells = array_column($result['charts']['booking_creation_heatmap']['series'][0]['points'], null, 'key');
        $this->assertNull($cells['5-00']['value']);
        $this->assertSame(0, $cells['5-00']['observed_seconds']);
        $this->assertSame(1, $cells['5-01']['value']);
        $this->assertSame(3600, $cells['5-01']['observed_seconds']);
        $this->assertSame(1, array_sum(array_column($cells, 'value')));
    }

    public function test_heatmap_uses_equivalent_partial_day_cutoffs(): void
    {
        $this->signIn();
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:15:30 UTC'));
        $attributes = $this->bookingAttributes();
        foreach (['2026-12-01 07:15:29', '2026-12-01 07:15:30', '2026-12-02 07:15:29', '2026-12-02 07:15:30'] as $created) {
            $this->createBooking($attributes, $created);
        }

        $result = $this->requestBatch([
            'date_from' => '2026-12-02', 'date_to' => '2026-12-02',
            'kpi_ids' => ['new_bookings'], 'explorer_chart_id' => 'booking_creation_heatmap',
        ])->assertOk()->assertJsonPath('period.is_partial', true)->assertJsonPath('period.previous.is_partial', true)->json();
        $series = $result['charts']['booking_creation_heatmap']['series'][0];
        $current = array_column($series['points'], null, 'key');
        $previous = array_column($series['previous']['points'], null, 'key');

        $this->assertSame(930, $current['3-10']['observed_seconds']);
        $this->assertSame(930, $previous['2-10']['observed_seconds']);
        $this->assertNull($current['3-11']['value']);
        $this->assertNull($previous['2-11']['value']);
        $this->assertSame(1, $result['kpis']['new_bookings']['value']);
        $this->assertSame(1, $result['kpis']['new_bookings']['comparison']['value']);
        $this->assertSame(1, array_sum(array_column($current, 'value')));
        $this->assertSame(1, array_sum(array_column($previous, 'value')));
    }

    public function test_error_and_undefined_values_are_not_reported_as_zero(): void
    {
        $this->signIn();
        Log::spy();
        $analytics = Mockery::mock(AnalyticsReport::class);
        $analytics->shouldReceive('bookingCounts')->once()->andThrow(new RuntimeException('private query details'));
        $this->app->instance(AnalyticsReport::class, $analytics);
        $this->requestBatch([
            'date_from' => '2000-01-01', 'date_to' => '2000-01-01', 'compare' => '0',
            'kpi_ids' => ['new_bookings', 'ai_sessions', 'average_ai_sessions_per_user'],
            'chart_ids' => ['new_bookings_trend', 'ai_sessions_trend'],
        ])->assertOk()
            ->assertJsonPath('kpis.new_bookings.state', 'error')
            ->assertJsonPath('kpis.new_bookings.value', null)
            ->assertJsonPath('charts.new_bookings_trend.series.0.state', 'error')
            ->assertJsonPath('charts.new_bookings_trend.series.0.points', null)
            ->assertJsonPath('kpis.ai_sessions.state', 'available')
            ->assertJsonPath('kpis.ai_sessions.value', 0)
            ->assertJsonPath('charts.ai_sessions_trend.series.0.points.0.value', 0)
            ->assertJsonPath('kpis.average_ai_sessions_per_user.state', 'not_applicable')
            ->assertJsonPath('kpis.average_ai_sessions_per_user.value', null)
            ->assertDontSee('private query details');
        Log::shouldHaveReceived('warning')->with('Batch analytics calculation failed.', [
            'item' => 'new_bookings', 'exception_type' => RuntimeException::class,
        ])->once();
    }

    private function assertResolvable(array $report): void
    {
        foreach ([...$report['kpis'], ...$report['charts']] as $reading) {
            $this->assertContains($reading['state'], ['available', 'not_applicable']);
            $this->assertNotSame('error', $reading['comparison']['state'] ?? null);
            foreach ($reading['series'] ?? [] as $series) {
                $this->assertSame('available', $series['state']);
                $this->assertNotSame('error', $series['previous']['state'] ?? null);
            }
        }
    }

    private function signIn(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'active']));
    }

    private function bookingAttributes(): array
    {
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider'])->id,
            'display_name' => 'Batch Test Studio',
            'slug' => 'batch-test-studio',
            'city' => 'Amman',
            'approval_status' => 'approved',
        ]);
        $profile->save();

        return [
            'provider_profile_id' => $profile->id,
            'customer_id' => User::factory()->create()->id,
            'status' => 'pending',
            'total_amount' => '25.000',
            'subtotal_amount' => '25.000',
            'agreed_scope' => 'Studio booking',
        ];
    }

    private function createBooking(array $attributes, string $created, ?string $starts = null): void
    {
        (new Booking)->forceFill($attributes + [
            'reference' => fake()->unique()->bothify('M36-########'),
            'created_at' => $created,
            'starts_at' => $starts,
        ])->save();
    }

    private function requestBatch(array $selection): TestResponse
    {
        return $this->getJson(self::ENDPOINT.'?'.http_build_query($selection));
    }
}
