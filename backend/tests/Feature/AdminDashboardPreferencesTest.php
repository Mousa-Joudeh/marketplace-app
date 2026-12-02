<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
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
            ->assertJsonPath('preferences', self::LAYOUT);

        $otherLayout = ['kpi_ids' => ['pending_providers'], 'chart_widget_ids' => [], 'quick_action_ids' => []];
        $this->actingAs($second)->getJson(self::URL)->assertOk()->assertJsonPath('revision', 0);
        $this->putJson(self::URL, ['revision' => 0] + $otherLayout)
            ->assertOk()->assertJsonPath('revision', 1)->assertJsonPath('preferences', $otherLayout);

        $this->actingAs($first->fresh())->getJson(self::URL)->assertOk()->assertJsonPath('preferences', self::LAYOUT);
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
            ->assertConflict()->assertJsonPath('revision', 1)->assertJsonPath('preferences', self::LAYOUT);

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

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin', 'status' => 'active']);
    }
}
