<?php

namespace Tests\Feature\Provider;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

final class ProviderDashboardTest extends TestCase
{
    use DatabaseTransactions;

    public function test_dashboard_uses_amman_boundaries_and_matches_the_m3_finance_export(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        [, $foreign] = ProviderCatalogTest::provider();
        $create = fn ($provider, array $fields) => ProviderReviewTest::booking($provider, $fields + [
            'status' => 'confirmed', 'created_at' => '2026-12-04 21:00:00', 'confirmed_at' => '2026-12-04 21:00:00',
            'total_amount' => '12.125',
        ]);
        $create($profile, ['reference' => '=M4']);
        $create($profile, ['status' => 'pending']);
        $create($profile, ['confirmed_at' => '2026-12-04 20:59:59', 'created_at' => '2026-12-04 20:59:59']);
        $create($profile, ['confirmed_at' => '2026-12-05 21:00:00', 'created_at' => '2026-12-05 21:00:00']);
        $create($foreign, []);
        $range = 'from=2026-12-05&until=2026-12-05';

        $this->actingAs($owner, 'web')->getJson('/api/provider/dashboard/registry')->assertOk()
            ->assertJsonPath('data.limits.kpis', 8)->assertJsonPath('data.limits.charts', 4)
            ->assertJsonPath('data.kpis.booking_value.unit', 'JOD');
        $query = http_build_query([
            'kpi_ids' => ['booking_value', 'bookings_created', 'pending_bookings'],
            'chart_ids' => ['booking_value_trend'], 'compare' => 'previous',
        ]);
        $this->getJson('/api/provider/dashboard?'.$range.'&'.$query)->assertOk()
            ->assertJsonPath('data.timezone', 'Asia/Amman')->assertJsonPath('data.settlement_status', 'unavailable')
            ->assertJsonPath('data.kpis.0.value', '12.125')->assertJsonPath('data.kpis.0.comparison.previous_value', '12.125')
            ->assertJsonPath('data.kpis.1.value', 2)->assertJsonPath('data.kpis.2.value', 1)
            ->assertJsonMissingPath('data.kpis.2.comparison')->assertJsonPath('data.charts.0.data.points.0.value', '12.125');
        $m3 = $this->get('/api/provider/finance/export?'.$range)->assertOk()->streamedContent();
        $m4 = $this->get('/api/provider/analytics/export?report=booking_value&'.$range)->assertOk()->streamedContent();
        $this->assertSame($m3, $m4);
        $this->assertStringContainsString('booking_value', $m4);
        $this->assertStringContainsString("'=M4", $m4);
        $m3Bookings = $this->get('/api/provider/bookings/export?status=pending&'.$range)->assertOk()->streamedContent();
        $m4Bookings = $this->get('/api/provider/analytics/export?report=bookings&status=pending&'.$range)->assertOk()->streamedContent();
        $this->assertSame($m3Bookings, $m4Bookings);
        $this->getJson('/api/provider/analytics/export?report=booking_value&format=xlsx&'.$range)->assertUnprocessable();
        $this->getJson('/api/provider/analytics?kpi_ids[]=unknown')->assertUnprocessable();
        $this->getJson('/api/provider/analytics?kpi_ids[]=booking_value&kpi_ids[]=booking_value')->assertUnprocessable();
    }
}
