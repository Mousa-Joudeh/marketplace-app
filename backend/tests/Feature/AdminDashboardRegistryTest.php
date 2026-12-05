<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminDashboardRegistryTest extends TestCase
{
    use DatabaseTransactions;

    private const REGISTRY = '/api/admin/dashboard/registry';

    private const PREFERENCES = '/api/admin/dashboard/preferences';

    public function test_registry_requires_an_active_admin(): void
    {
        $this->getJson(self::REGISTRY)->assertUnauthorized();

        foreach ([['customer', 'active'], ['provider', 'active'], ['admin', 'suspended']] as [$role, $status]) {
            $this->actingAs((new User)->forceFill(compact('role', 'status')))
                ->getJson(self::REGISTRY)->assertForbidden();
        }
    }

    public function test_registry_is_metadata_only_and_every_chart_references_a_supported_metric(): void
    {
        $admin = (new User)->forceFill(['id' => 1, 'role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);
        DB::enableQueryLog();

        try {
            $registry = $this->getJson(self::REGISTRY)->assertOk()
                ->assertHeader('Cache-Control', 'no-store, private')
                ->assertJsonCount(24, 'kpis')
                ->assertJsonCount(10, 'charts')
                ->json();
            $this->assertSame([], DB::getQueryLog());
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }

        $kpis = array_column($registry['kpis'], null, 'id');
        $charts = array_column($registry['charts'], null, 'id');
        $this->assertCount(count($registry['kpis']), $kpis);
        $this->assertCount(count($registry['charts']), $charts);

        foreach ($kpis as $metric) {
            $this->assertArrayNotHasKey('value', $metric);
            $this->assertArrayNotHasKey('availability', $metric);
        }

        foreach ($charts as $chart) {
            $references = isset($chart['metric_id']) ? [$chart['metric_id']] : $chart['metric_ids'];
            $this->assertNotEmpty($references);
            foreach ($references as $metricId) {
                $this->assertArrayHasKey($metricId, $kpis);
            }
            $this->assertNotEmpty($chart['compatible_chart_types']);
        }

        $this->assertSame('new_bookings_filters', $charts['new_bookings_trend']['drill_down_filters_field']);
        $this->assertNull($charts['ai_sessions_by_tool']['drill_down_filters_field']);
        $this->assertNull($kpis['ai_sessions']['drill_down']);
        $this->assertSame('/ai-operations', $kpis['ai_sessions']['report_path']);
    }

    public function test_preferences_reuse_registry_identifiers_and_preserve_saved_order(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);

        $registry = $this->getJson(self::REGISTRY)->assertOk()->json();
        $preferences = $this->getJson(self::PREFERENCES)->assertOk()->json();
        $option = fn (array $entry): array => ['id' => $entry['id'], 'label' => $entry['label']];

        $this->assertSame(array_map($option, $registry['kpis']), $preferences['options']['kpi_ids']);
        $this->assertSame(array_map($option, $registry['charts']), $preferences['options']['chart_widget_ids']);
        $this->assertSame(array_map($option, $registry['quick_actions']), $preferences['options']['quick_action_ids']);
        $this->assertSame(['manage_users', 'provider_approval_queue', 'manage_providers', 'browse_spaces'],
            $preferences['defaults']['quick_action_ids']);

        $layout = array_map(fn ($value) => is_array($value) ? array_reverse($value) : $value, $preferences['defaults']);
        $this->putJson(self::PREFERENCES, ['revision' => 0] + $layout)
            ->assertOk()->assertJsonPath('preferences', $layout)
            ->assertJsonPath('schema_version', 1)->assertJsonPath('revision', 1);
        $this->actingAs($admin->fresh())->getJson(self::PREFERENCES)
            ->assertOk()->assertJsonPath('preferences', $layout)->assertJsonPath('revision', 1);

        $this->putJson(self::PREFERENCES, ['revision' => 1] + array_replace($layout, [
            'kpi_ids' => ['platform_revenue'],
            'chart_widget_ids' => ['payments_trend'],
        ]))->assertUnprocessable()->assertJsonValidationErrors(['kpi_ids.0', 'chart_widget_ids.0']);
    }

    public function test_quick_actions_keep_stable_destinations_and_reuse_the_existing_queue_count(): void
    {
        $this->actingAs((new User)->forceFill(['id' => 1, 'role' => 'admin', 'status' => 'active']));
        $actions = $this->getJson(self::REGISTRY)->assertOk()->assertJsonCount(4, 'quick_actions')->json('quick_actions');
        $this->assertSame([
            ['/users', []],
            ['/work-queue', ['type' => 'pending_providers']],
            ['/providers', ['status' => 'all']],
            ['/spaces', []],
        ], array_map(fn (array $action): array => [$action['destination']['path'], $action['destination']['filters']], $actions));
        $metric = $actions[1]['count_metric_id'];
        $batch = $this->getJson('/api/admin/analytics/batch?'.http_build_query(['kpi_ids' => [$metric]]))
            ->assertOk()->assertJsonPath("kpis.{$metric}.value", 0);
        $filters = $actions[1]['destination']['filters'];
        $queue = $this->getJson('/api/admin/work-queue?'.http_build_query($filters))->assertOk();
        $this->assertSame($batch->json("kpis.{$metric}.value"), $queue->json('counts.pending_providers'));
    }

    public function test_new_bookings_metadata_matches_the_existing_analytics_contract(): void
    {
        $this->actingAs((new User)->forceFill(['id' => 1, 'role' => 'admin', 'status' => 'active']));
        $metric = $this->getJson(self::REGISTRY)->assertOk()->json('kpis.0');
        $query = $metric['source']['query'] + ['date_from' => '2021-03-26', 'date_to' => '2021-03-27'];

        $this->getJson($metric['source']['endpoint'].'?'.http_build_query($query))
            ->assertOk()
            ->assertJsonPath('new_bookings_comparison.metric_id', $metric['id'])
            ->assertJsonPath('new_bookings_comparison.unit', $metric['unit'])
            ->assertJsonPath('new_bookings_comparison.date_basis', $metric['date_basis'])
            ->assertJsonPath('new_bookings_comparison.availability', 'available')
            ->assertJsonPath('daily.1.date', '2021-03-27');
    }
}
