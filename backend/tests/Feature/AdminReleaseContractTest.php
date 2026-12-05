<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Category;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\Space;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use Psr\Log\NullLogger;
use Tests\TestCase;

class AdminReleaseContractTest extends TestCase
{
    use DatabaseTransactions;

    public static function ineligibleListings(): array
    {
        return [
            'wrong role' => ['customer', 'active', 'approved', true, false, 'The linked account must have the provider role before publishing.'],
            'suspended account' => ['provider', 'suspended', 'approved', true, false, 'The provider account must be active before publishing.'],
            'deleted account' => ['provider', 'active', 'approved', true, true, 'The provider account must be active before publishing.'],
            'pending approval' => ['provider', 'active', 'pending', true, false, 'The provider must be approved before publishing.'],
            'inactive category' => ['provider', 'active', 'approved', false, false, 'The category must be active before publishing.'],
        ];
    }

    #[DataProvider('ineligibleListings')]
    public function test_ineligible_publication_leaves_state_and_audit_unchanged(
        string $role,
        string $accountStatus,
        string $approval,
        bool $categoryActive,
        bool $accountDeleted,
        string $message,
    ): void {
        $admin = $this->signIn();
        [$space, $account] = $this->listing($role, $accountStatus, $approval, $categoryActive);
        if ($accountDeleted) {
            $account->delete();
        }
        Log::shouldReceive('channel')->with('single')->never();
        $path = '/api/admin/catalog/spaces/'.$space->id.'/status';
        $this->patchJson($path, ['status' => 'published'])->assertConflict()->assertJsonPath('message', $message);
        $this->assertSame('draft', $space->fresh()->status);
        $this->assertDatabaseMissing('marketplace_activity_events', [
            'subject_type' => 'spaces', 'subject_id' => $space->id, 'actor_id' => $admin->id,
        ]);
    }

    public function test_eligible_publication_and_hiding_reconcile_with_metrics_and_keep_atomic_audit(): void
    {
        $admin = $this->signIn();
        [$space, $owner] = $this->listing();
        Log::shouldReceive('channel')->with('single')->twice()->andReturn(new NullLogger);
        Log::shouldReceive('error')->once();
        $path = '/api/admin/catalog/spaces/'.$space->id.'/status';
        $feed = '/api/admin/audit-log?'.http_build_query(['subject_type' => 'spaces', 'subject_id' => $space->id, 'actor_id' => $admin->id]);

        $this->patchJson($path, ['status' => 'published'])->assertOk()
            ->assertExactJson(['data' => ['id' => $space->id, 'status' => 'published']]);
        $metric = $this->getJson('/api/admin/analytics/batch?kpi_ids[]=eligible_published_spaces')->assertOk()
            ->assertJsonPath('kpis.eligible_published_spaces.value', 1)
            ->json('kpis.eligible_published_spaces.drill_down');
        $this->getJson('/api/admin/catalog'.$metric['path'].'?'.http_build_query($metric['filters']))
            ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $space->id);
        $this->getJson($feed)->assertOk()->assertJsonPath('data.0.event_type', 'catalog.published');

        $owner->forceFill(['status' => 'suspended'])->save();
        $this->patchJson($path, ['status' => 'hidden', 'reason' => 'Synthetic hide decision'])->assertOk()
            ->assertJsonPath('data.status', 'hidden');
        $this->getJson($feed)->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.event_type', 'catalog.hidden');

        $owner->forceFill(['status' => 'active'])->save();
        MarketplaceActivityEvent::creating(fn (): bool => false);
        $this->patchJson($path, ['status' => 'published'])->assertStatus(500);
        $this->assertSame('hidden', $space->fresh()->status);
        $this->getJson($feed)->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_saved_layout_and_anchored_booking_contract_work_across_admin_endpoints(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02T09:00:00Z'));
        $this->signIn();
        [$space] = $this->listing();
        $customer = User::factory()->create(['role' => 'customer']);
        $booking = (new Booking)->forceFill([
            'customer_id' => $customer->id, 'provider_profile_id' => $space->provider_profile_id,
            'reference' => 'RELEASE-BOOKING', 'status' => 'pending', 'total_amount' => 25, 'subtotal_amount' => 25,
            'agreed_scope' => 'Fixture private scope', 'created_at' => '2026-12-02 08:00:00',
            'starts_at' => '2026-12-02 08:30:00',
        ]);
        $booking->save();
        $registry = $this->getJson('/api/admin/dashboard/registry')->assertOk()
            ->assertJsonCount(24, 'kpis')->assertJsonCount(10, 'charts')->assertJsonCount(4, 'quick_actions');
        $preferences = '/api/admin/dashboard/preferences';
        $defaults = $this->getJson($preferences)->assertOk()->json('defaults');
        $this->assertSame($defaults['quick_action_ids'], array_column($registry->json('quick_actions'), 'id'));
        $layout = ['kpi_ids' => ['past_start_pending_bookings', 'new_bookings'], 'chart_widget_ids' => ['new_bookings_trend'], 'quick_action_ids' => []];
        $this->putJson($preferences, ['revision' => 0] + $layout)->assertOk()->assertJsonPath('preferences', $layout + ['featured_kpi_id' => null]);
        $this->getJson($preferences)->assertOk()->assertJsonPath('preferences', $layout + ['featured_kpi_id' => null]);

        $period = ['date_from' => '2026-12-02', 'date_to' => '2026-12-02'];
        $batch = $this->getJson('/api/admin/analytics/batch?'.http_build_query($period + array_intersect_key($layout, ['kpi_ids' => true])
            + ['chart_ids' => $layout['chart_widget_ids']]))->assertOk()
            ->assertJsonPath('period.is_partial', true)->assertJsonPath('kpis.new_bookings.value', 1)
            ->assertJsonPath('kpis.new_bookings.comparison.percent_change', null);
        $metric = $batch->json('kpis.past_start_pending_bookings');
        $this->getJson('/api/admin'.$metric['drill_down']['path'].'?'.http_build_query($metric['drill_down']['filters']))
            ->assertOk()->assertJsonPath('total', $metric['value'])->assertJsonPath('data.0.id', $booking->id);
        $queue = $this->getJson('/api/admin/work-queue?'.http_build_query([
            'view' => 'smart', 'type' => 'past_start_pending_bookings', 'as_of' => $batch->json('as_of'),
        ]))->assertOk()->assertJsonPath('items.total', $metric['value']);
        $search = $this->getJson('/api/admin/search?'.http_build_query(['q' => $booking->reference, 'types' => ['bookings']]))
            ->assertOk()->json('groups.bookings.items.0.destination.path');
        $this->assertSame($queue->json('items.data.0.record_url'), $search);
        $this->getJson('/api/admin'.$search.'?view=preview')->assertOk()->assertJsonPath('data.id', (string) $booking->id)
            ->assertDontSee('Fixture private scope');
        $this->getJson('/api/admin/analytics/marketplace?'.http_build_query($period))->assertOk()
            ->assertJsonPath('period.booking_customers.current.value', 1);
        $this->getJson('/api/admin/ai/operations?'.http_build_query($period))->assertOk()->assertJsonPath('sessions.count', 0);
        $this->getJson('/api/admin/dashboard')->assertOk()->assertJsonPath('metrics.bookings', 1);

        Http::preventStrayRequests()->fake();
        config(['services.openai.key' => null]);
        $this->getJson('/api/admin/ai/insights?'.http_build_query($period))->assertOk()
            ->assertJsonPath('report.evidence.past_start_pending_bookings.value', $metric['value']);
        $this->postJson('/api/admin/ai/insights', ['mode' => 'hybrid'] + $period)->assertOk()
            ->assertJsonPath('status', 'unavailable')->assertJsonPath('insights', null);
        Http::assertNothingSent();
    }

    private function signIn(): User
    {
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);

        return $admin;
    }

    private function listing(
        string $role = 'provider',
        string $accountStatus = 'active',
        string $approval = 'approved',
        bool $categoryActive = true,
    ): array {
        $account = User::factory()->create(['role' => $role, 'status' => $accountStatus]);
        $provider = (new ProviderProfile)->forceFill([
            'user_id' => $account->id, 'display_name' => 'Release studio', 'slug' => 'release-studio',
            'city' => 'Amman', 'approval_status' => $approval,
        ]);
        $provider->save();
        $category = (new Category)->forceFill(['name' => 'Release category', 'slug' => 'release-category', 'is_active' => $categoryActive]);
        $category->save();
        $space = (new Space)->forceFill([
            'provider_profile_id' => $provider->id, 'category_id' => $category->id, 'title' => 'Release space',
            'slug' => 'release-space', 'address' => 'Synthetic address', 'city' => 'Amman',
            'hourly_rate' => 25, 'capacity' => 4, 'status' => 'draft',
        ]);
        $space->save();

        return [$space, $account];
    }
}
