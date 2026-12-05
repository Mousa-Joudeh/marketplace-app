<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminDashboardPreferencesTest extends TestCase
{
    use DatabaseTransactions;

    private const URL = '/api/admin/dashboard/preferences';

    private const LAYOUT = [
        'kpi_ids' => ['ai_sessions', 'new_bookings'],
        'chart_widget_ids' => ['ai_sessions_by_tool', 'new_bookings_trend'],
        'quick_action_ids' => ['browse_spaces', 'manage_users'],
    ];

    public function test_new_admin_receives_defaults_and_supported_options_without_a_write(): void
    {
        $admin = $this->admin();
        $response = $this->actingAs($admin)->getJson(self::URL)
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('revision', 0)
            ->assertJsonPath('schema_version', 1)
            ->assertJsonPath('defaults.featured_kpi_id', null)
            ->assertJsonPath('preferences.featured_kpi_id', null)
            ->assertJsonPath('limits.kpi_ids', ['min' => 1, 'max' => 8])
            ->assertJsonPath('limits.chart_widget_ids', ['min' => 0, 'max' => 4])
            ->assertJsonPath('limits.quick_action_ids', ['min' => 0, 'max' => 4])
            ->assertJsonPath('defaults.kpi_ids', ['new_bookings', 'pending_providers', 'bookings_total', 'spaces_total', 'services_total', 'ai_sessions'])
            ->assertJsonPath('defaults.chart_widget_ids', ['new_bookings_trend', 'ai_sessions_by_tool'])
            ->assertJsonPath('defaults.quick_action_ids', ['manage_users', 'provider_approval_queue', 'manage_providers', 'browse_spaces']);

        $this->assertSame($response->json('defaults'), $response->json('preferences'));
        $this->assertSame(['id' => 'new_bookings', 'label' => 'New bookings'], $response->json('options.kpi_ids.0'));
        $this->assertDatabaseMissing('admin_dashboard_preferences', ['user_id' => $admin->id]);
    }

    public function test_order_persists_and_layouts_are_isolated_per_admin(): void
    {
        $first = $this->admin();
        $second = $this->admin();

        $this->actingAs($first)->putJson(self::URL, ['revision' => 0] + self::LAYOUT)
            ->assertOk()->assertJsonPath('revision', 1)->assertJsonPath('schema_version', 1)
            ->assertJsonPath('preferences', self::LAYOUT + ['featured_kpi_id' => null]);

        $otherLayout = ['kpi_ids' => ['pending_providers'], 'chart_widget_ids' => [], 'quick_action_ids' => []];
        $this->actingAs($second)->getJson(self::URL)->assertOk()->assertJsonPath('revision', 0);
        $this->putJson(self::URL, ['revision' => 0] + $otherLayout)
            ->assertOk()->assertJsonPath('revision', 1)->assertJsonPath('preferences', $otherLayout + ['featured_kpi_id' => null]);

        $this->actingAs($first->fresh())->getJson(self::URL)->assertOk()->assertJsonPath('preferences', self::LAYOUT + ['featured_kpi_id' => null]);
        $this->assertDatabaseHas('admin_dashboard_preferences', ['user_id' => $first->id, 'revision' => 1]);
        $this->assertDatabaseHas('admin_dashboard_preferences', ['user_id' => $second->id, 'revision' => 1]);
    }

    public function test_reset_is_a_versioned_write_and_stale_requests_return_current_preferences(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin)->putJson(self::URL, ['revision' => 5, 'reset_to_default' => true])
            ->assertConflict()->assertJsonPath('revision', 0);
        $this->assertDatabaseMissing('admin_dashboard_preferences', ['user_id' => $admin->id]);

        $this->putJson(self::URL, ['revision' => 0] + self::LAYOUT)->assertOk()->assertJsonPath('revision', 1);
        $this->putJson(self::URL, ['revision' => 0, 'reset_to_default' => true])
            ->assertConflict()->assertJsonPath('revision', 1)->assertJsonPath('preferences', self::LAYOUT + ['featured_kpi_id' => null]);

        $reset = $this->putJson(self::URL, ['revision' => 1, 'reset_to_default' => true])
            ->assertOk()->assertJsonPath('revision', 2);
        $this->assertSame($reset->json('defaults'), $reset->json('preferences'));
        $this->putJson(self::URL, ['revision' => 1] + self::LAYOUT)
            ->assertConflict()->assertJsonPath('revision', 2)->assertJsonPath('preferences', $reset->json('defaults'));
        $this->assertSame(1, $admin->adminDashboardPreference()->count());
    }

    public function test_only_active_admins_can_read_and_write_preferences(): void
    {
        $body = ['revision' => 0] + self::LAYOUT;
        $this->getJson(self::URL)->assertUnauthorized();
        $this->putJson(self::URL, $body)->assertUnauthorized();

        foreach ([['customer', 'active'], ['provider', 'active'], ['admin', 'suspended']] as [$role, $status]) {
            $user = User::factory()->create(compact('role', 'status'));
            $this->actingAs($user)->getJson(self::URL)->assertForbidden();
            $this->putJson(self::URL, $body)->assertForbidden();
            $this->assertDatabaseMissing('admin_dashboard_preferences', ['user_id' => $user->id]);
        }
    }

    public function test_invalid_preferences_are_rejected_without_persisting_a_layout(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin);
        $body = ['revision' => 0] + self::LAYOUT;

        foreach ([
            [['revision' => -1], 'revision'],
            [['revision' => '0'], 'revision'],
            [['reset_to_default' => 'true'], 'reset_to_default'],
            [['kpi_ids' => []], 'kpi_ids'],
            [['kpi_ids' => array_fill(0, 9, 'new_bookings')], 'kpi_ids'],
            [['kpi_ids' => ['first' => 'new_bookings']], 'kpi_ids'],
            [['kpi_ids' => ['gmv']], 'kpi_ids.0'],
            [['kpi_ids' => ['new_bookings', 'new_bookings']], 'kpi_ids.1'],
            [['chart_widget_ids' => ['new_bookings']], 'chart_widget_ids.0'],
            [['chart_widget_ids' => array_fill(0, 5, 'new_bookings_trend')], 'chart_widget_ids'],
            [['quick_action_ids' => ['https://example.test/approve']], 'quick_action_ids.0'],
            [['quick_action_ids' => array_fill(0, 5, 'browse_spaces')], 'quick_action_ids'],
            [['reset_to_default' => true, 'chart_widget_ids' => []], 'chart_widget_ids'],
            [['user_id' => $admin->id, 'schema_version' => 2], 'preferences'],
        ] as [$invalid, $field]) {
            $this->putJson(self::URL, array_replace($body, $invalid))
                ->assertUnprocessable()->assertJsonValidationErrors($field);
        }

        $this->putJson(self::URL, ['revision' => 0])->assertUnprocessable()->assertJsonValidationErrors([
            'kpi_ids', 'chart_widget_ids', 'quick_action_ids',
        ]);
        $this->assertDatabaseMissing('admin_dashboard_preferences', ['user_id' => $admin->id]);
    }

    public function test_legacy_layout_row_reads_existing_preferences_and_a_null_featured_kpi(): void
    {
        $admin = $this->admin();
        DB::table('admin_dashboard_preferences')->insert([
            'user_id' => $admin->id,
            'revision' => 6,
            ...array_map(fn (array $value): string => json_encode($value, JSON_THROW_ON_ERROR), self::LAYOUT),
        ]);

        $this->actingAs($admin)->getJson(self::URL)->assertOk()
            ->assertJsonPath('revision', 6)
            ->assertJsonPath('schema_version', 1)
            ->assertJsonPath('preferences', self::LAYOUT + ['featured_kpi_id' => null]);
    }

    public function test_featured_kpi_can_be_selected_replaced_and_removed(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin);
        foreach (['ai_sessions', 'new_bookings', null] as $revision => $featured) {
            $this->putJson(self::URL, ['revision' => $revision, 'featured_kpi_id' => $featured] + self::LAYOUT)
                ->assertOk()->assertJsonPath('revision', $revision + 1)
                ->assertJsonPath('preferences', self::LAYOUT + ['featured_kpi_id' => $featured]);
        }

        $this->assertDatabaseHas('admin_dashboard_preferences', [
            'user_id' => $admin->id, 'revision' => 3, 'featured_kpi_id' => null,
        ]);
    }

    public function test_featured_kpi_counts_toward_the_eight_selected_kpis(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin);
        $selected = ['new_bookings', 'ai_sessions', 'pending_providers', 'bookings_total', 'spaces_total', 'services_total', 'new_ai_users', 'new_provider_profiles'];
        $layout = array_replace(self::LAYOUT, ['kpi_ids' => $selected]);
        $this->putJson(self::URL, ['revision' => 0, 'featured_kpi_id' => 'ai_sessions'] + $layout)
            ->assertOk()->assertJsonCount(8, 'preferences.kpi_ids')
            ->assertJsonPath('preferences.featured_kpi_id', 'ai_sessions');

        $layout['kpi_ids'][] = 'new_customer_accounts';
        $this->putJson(self::URL, ['revision' => 1, 'featured_kpi_id' => 'ai_sessions'] + $layout)
            ->assertUnprocessable()->assertJsonValidationErrors('kpi_ids');
    }

    public function test_invalid_ineligible_and_unselected_featured_kpis_are_rejected(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin);
        $layout = array_replace(self::LAYOUT, ['kpi_ids' => ['new_bookings', 'pending_providers']]);

        foreach (['unknown', 'pending_providers', 'ai_sessions', '', ' new_bookings ', 123, ['new_bookings']] as $featured) {
            $this->putJson(self::URL, ['revision' => 0, 'featured_kpi_id' => $featured] + $layout)
                ->assertUnprocessable()->assertJsonValidationErrors('featured_kpi_id');
        }
        $this->putJson(self::URL, ['revision' => 0, 'reset_to_default' => true, 'featured_kpi_id' => null])
            ->assertUnprocessable()->assertJsonValidationErrors('featured_kpi_id');
        $this->assertDatabaseMissing('admin_dashboard_preferences', ['user_id' => $admin->id]);
    }

    public function test_omitting_featured_kpi_preserves_it_only_while_selected(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin);
        $this->putJson(self::URL, ['revision' => 0, 'featured_kpi_id' => 'ai_sessions'] + self::LAYOUT)
            ->assertOk()->assertJsonPath('preferences.featured_kpi_id', 'ai_sessions');

        $changed = array_replace(self::LAYOUT, ['kpi_ids' => ['new_bookings', 'ai_sessions'], 'chart_widget_ids' => []]);
        $this->putJson(self::URL, ['revision' => 1] + $changed)
            ->assertOk()->assertJsonPath('preferences', $changed + ['featured_kpi_id' => 'ai_sessions']);

        $removed = array_replace($changed, ['kpi_ids' => ['new_bookings']]);
        $this->putJson(self::URL, ['revision' => 2] + $removed)
            ->assertOk()->assertJsonPath('preferences', $removed + ['featured_kpi_id' => null]);
    }

    public function test_omitted_existing_feature_is_cleared_if_registry_ineligible(): void
    {
        $admin = $this->admin();
        $layout = array_replace(self::LAYOUT, ['kpi_ids' => ['new_bookings', 'pending_providers']]);
        DB::table('admin_dashboard_preferences')->insert([
            'user_id' => $admin->id,
            'revision' => 1,
            'featured_kpi_id' => 'pending_providers',
            ...array_map(fn (array $value): string => json_encode($value, JSON_THROW_ON_ERROR), $layout),
        ]);

        $this->actingAs($admin)->putJson(self::URL, ['revision' => 1] + $layout)
            ->assertOk()->assertJsonPath('revision', 2)
            ->assertJsonPath('preferences', $layout + ['featured_kpi_id' => null]);
    }

    public function test_featured_state_is_isolated_and_stale_clients_receive_the_winning_layout(): void
    {
        $admin = $this->admin();
        $other = $this->admin();

        $this->actingAs($admin)->getJson(self::URL)->assertOk()->assertJsonPath('revision', 0);
        $this->getJson(self::URL)->assertOk()->assertJsonPath('revision', 0);
        $this->putJson(self::URL, ['revision' => 0, 'featured_kpi_id' => 'ai_sessions'] + self::LAYOUT)
            ->assertOk()->assertJsonPath('revision', 1);
        $this->putJson(self::URL, ['revision' => 0, 'featured_kpi_id' => 'new_bookings'] + self::LAYOUT)
            ->assertConflict()->assertJsonPath('revision', 1)
            ->assertJsonPath('preferences', self::LAYOUT + ['featured_kpi_id' => 'ai_sessions']);

        $this->actingAs($other)->putJson(self::URL, ['revision' => 0, 'featured_kpi_id' => 'new_bookings'] + self::LAYOUT)
            ->assertOk()->assertJsonPath('preferences.featured_kpi_id', 'new_bookings');

        $this->actingAs($admin)->putJson(self::URL, ['revision' => 1, 'reset_to_default' => true])
            ->assertOk()->assertJsonPath('revision', 2)->assertJsonPath('preferences.featured_kpi_id', null);
        $this->actingAs($other)->getJson(self::URL)->assertOk()
            ->assertJsonPath('revision', 1)->assertJsonPath('preferences.featured_kpi_id', 'new_bookings');
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin', 'status' => 'active']);
    }
}
