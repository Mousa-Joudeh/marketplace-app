<?php

namespace Tests\Feature;

use App\Models\AiSession;
use App\Models\AiSubscription;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class AdminAiPerformanceTest extends TestCase
{
    use DatabaseTransactions;

    private const REPORT = '/api/admin/ai/operations';

    private const PERFORMANCE = self::REPORT.'?include=ai_performance';

    public function test_period_users_reconcile_and_daily_counts_follow_historical_amman_dst(): void
    {
        $this->signIn();
        $returning = User::factory()->create();
        $firstDay = User::factory()->create();
        $secondDay = User::factory()->create();
        $this->recordSession($returning, '2021-03-20 10:00:00');
        $this->recordSession($returning, '2021-03-25 21:59:59');
        $this->recordSession($returning, '2021-03-25 22:00:00', 'planning', 'failed');
        $this->recordSession($firstDay, '2021-03-26 20:59:59');
        $this->recordSession($firstDay, '2021-03-27 20:59:59', 'capture', 'created');
        $this->recordSession($returning, '2021-03-26 21:00:00', 'capture');
        $this->recordSession($secondDay, '2021-03-26 21:00:00');
        $this->recordSession(User::factory()->create(), '2021-03-27 21:00:00');
        $this->subscription($returning, '2021-03-25 21:59:59', 'expired');
        $this->subscription($returning, '2021-03-25 22:00:00', 'trial');
        $this->subscription($returning, '2021-03-26 21:00:00', 'active');
        $this->subscription($returning, '2021-03-27 21:00:00', 'active');

        $report = $this->getJson(self::PERFORMANCE.'&date_from=2021-03-26&date_to=2021-03-27')
            ->assertOk()
            ->assertJsonPath('timezone', 'Asia/Amman')
            ->assertJsonPath('sessions.count', 5)
            ->assertJsonPath('subscriptions_started.count', 2)
            ->assertJsonPath('ai_performance.is_partial', false)
            ->assertJsonPath('ai_performance.metrics.ai_sessions.current.value', 5)
            ->assertJsonPath('ai_performance.metrics.new_ai_subscriptions.current.value', 2)
            ->assertJsonPath('ai_performance.metrics.new_ai_subscriptions.previous.value', 1)
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.current.value', 1.67)
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.previous.value', 1)
            ->assertJsonPath('ai_performance.metrics.new_ai_users.percent_change', null)
            ->assertJsonMissing(['inputs' => ['prompt' => 'not exposed']])
            ->assertJsonMissing(['output' => ['text' => 'not exposed']])
            ->json();

        $performance = $report['ai_performance'];
        $this->assertSame([
            ['date' => '2021-03-26', 'ai_sessions' => 2, 'new_ai_users' => 1],
            ['date' => '2021-03-27', 'ai_sessions' => 3, 'new_ai_users' => 1],
        ], $performance['daily']);
        $metrics = $performance['metrics'];
        foreach (['current' => [3, 2, 1], 'previous' => [1, 0, 1]] as $side => [$unique, $first, $returningCount]) {
            $this->assertSame($unique, $metrics['unique_ai_users'][$side]['value']);
            $this->assertSame($first, $metrics['new_ai_users'][$side]['value']);
            $this->assertSame($returningCount, $metrics['returning_ai_users'][$side]['value']);
            $this->assertSame($unique, $metrics['new_ai_users'][$side]['value'] + $metrics['returning_ai_users'][$side]['value']);
        }

        $legacy = $this->getJson(self::REPORT.'?date_from=2021-03-26&date_to=2021-03-26')
            ->assertOk()->assertJsonPath('sessions.count', 2)->assertJsonPath('subscriptions_started.count', 1)
            ->json();
        $this->assertSame(['date_from', 'date_to', 'timezone', 'sessions', 'subscriptions_started'], array_keys($legacy));
        $this->assertSame(['count', 'input_tokens', 'output_tokens', 'by_tool_and_status'], array_keys($legacy['sessions']));
        $this->assertNull($legacy['sessions']['by_tool_and_status'][0]['input_tokens']);
        $this->assertSame(0, $legacy['sessions']['input_tokens']);
    }

    public function test_partial_day_comparison_uses_same_local_cutoff_and_legacy_uses_full_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00 UTC'));
        $this->signIn();
        $user = User::factory()->create();
        $this->recordSession($user, '2026-12-01 06:59:59');
        $this->recordSession($user, '2026-12-01 07:00:00');
        $this->recordSession($user, '2026-12-02 06:59:59');
        $this->recordSession($user, '2026-12-02 07:00:00');
        $this->subscription($user, '2026-12-02 07:00:00', 'active');

        $this->getJson(self::PERFORMANCE.'&date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()
            ->assertJsonPath('ai_performance.as_of', '2026-12-02T07:00:00Z')
            ->assertJsonPath('ai_performance.is_partial', true)
            ->assertJsonPath('ai_performance.daily.0.ai_sessions', 1)
            ->assertJsonPath('ai_performance.metrics.ai_sessions.current.value', 1)
            ->assertJsonPath('ai_performance.metrics.ai_sessions.previous.value', 1)
            ->assertJsonPath('ai_performance.metrics.returning_ai_users.current.value', 1)
            ->assertJsonPath('ai_performance.metrics.new_ai_users.previous.value', 1)
            ->assertJsonPath('subscriptions_started.count', 0);
        $this->getJson(self::REPORT.'?date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()->assertJsonPath('sessions.count', 2)->assertJsonPath('subscriptions_started.count', 1)
            ->assertJsonMissingPath('ai_performance');
    }

    public function test_empty_populations_have_undefined_averages_and_percentage_changes(): void
    {
        $this->signIn();
        $this->getJson(self::PERFORMANCE.'&date_from=2021-10-28&date_to=2021-10-29')
            ->assertOk()
            ->assertJsonPath('ai_performance.metrics.unique_ai_users.current.value', 0)
            ->assertJsonPath('ai_performance.metrics.unique_ai_users.percent_change', null)
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.availability', 'not_applicable')
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.current.value', null)
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.previous.value', null)
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.absolute_change', null)
            ->assertJsonPath('ai_performance.metrics.average_ai_sessions_per_user.percent_change', null)
            ->assertJsonPath('ai_performance.daily.1.new_ai_users', 0);
    }

    public function test_advanced_report_requires_an_active_admin_and_valid_dates(): void
    {
        $this->getJson(self::PERFORMANCE)->assertUnauthorized();
        foreach ([['customer', 'active'], ['provider', 'active'], ['admin', 'suspended']] as [$role, $status]) {
            $this->actingAs(User::factory()->create(compact('role', 'status')))->getJson(self::PERFORMANCE)->assertForbidden();
        }

        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00 UTC'));
        $this->signIn();
        $this->getJson(self::REPORT.'?include=other')->assertUnprocessable()->assertJsonValidationErrors('include');
        $this->getJson(self::PERFORMANCE.'&date_from=2026-01-01&date_to=2026-04-01')->assertUnprocessable()->assertJsonValidationErrors('date_to');
        $this->getJson(self::PERFORMANCE.'&date_from=2026-12-03&date_to=2026-12-03')->assertUnprocessable()->assertJsonValidationErrors('date_to');
        $this->getJson(self::REPORT.'?date_from=2026-12-03&date_to=2026-12-03')->assertOk();
    }

    private function signIn(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'active']));
    }

    private function recordSession(User $user, string $createdAt, string $tool = 'planning', string $status = 'created'): void
    {
        (new AiSession)->forceFill([
            'user_id' => $user->id,
            'inputs' => ['prompt' => 'not exposed'],
            'output' => ['text' => 'not exposed'],
            'tool_key' => $tool,
            'status' => $status,
            'created_at' => $createdAt,
        ])->save();
    }

    private function subscription(User $user, string $startsAt, string $status): void
    {
        (new AiSubscription)->forceFill([
            'user_id' => $user->id,
            'plan_code' => 'example',
            'starts_at' => $startsAt,
            'ends_at' => CarbonImmutable::parse($startsAt, 'UTC')->addMonth(),
            'status' => $status,
            'usage_limit' => 10,
            'price_amount' => '10.000',
            'currency' => 'JOD',
        ])->save();
    }
}
