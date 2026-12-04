<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\AnalyticsReport;
use App\Services\Admin\GenerateAdminInsights;
use App\Services\Admin\RecordMarketplaceActivity;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class AdminHybridIntelligenceTest extends TestCase
{
    use DatabaseTransactions;

    private const ENDPOINT = '/api/admin/ai/insights';

    private const PROVIDER = 'https://api.openai.com/v1/responses';

    protected function connectionsToTransact(): array
    {
        return $this->name() === 'test_overlapping_generation_uses_an_independent_mysql_session_and_expired_locks_recover' ? [] : [null];
    }

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        config(['services.openai.key' => 'mock-key-never-transmitted-live']);
    }

    public function test_read_only_auth_validation_and_no_data_never_call_ai(): void
    {
        Http::fake();
        $this->getJson(self::ENDPOINT)->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'customer', 'status' => 'active']))
            ->getJson(self::ENDPOINT)->assertForbidden();
        $this->signIn();
        $this->travelTo(CarbonImmutable::parse('2026-12-02T09:30:00Z'));
        $this->getJson(self::ENDPOINT.'?date_from=2026-12-03&date_to=2026-12-03')->assertUnprocessable();
        $this->getJson(self::ENDPOINT.'?date_from=2026-09-01&date_to=2026-12-02')->assertUnprocessable();
        $this->getJson(self::ENDPOINT.'?mode=hybrid')->assertUnprocessable();
        $this->postJson(self::ENDPOINT, ['mode' => 'hybrid', 'prompt' => 'not accepted'])->assertUnprocessable();
        $this->getJson(self::ENDPOINT)->assertOk()
            ->assertJsonPath('report.evidence.new_bookings.value', 0)
            ->assertJsonPath('report.evidence.new_bookings.comparison.percent_change', null)
            ->assertJsonPath('report.evidence.recorded_admin_actions.coverage.historical_coverage', 'unavailable')
            ->assertJsonCount(0, 'report.findings');
        $this->postJson(self::ENDPOINT, ['mode' => 'hybrid'])->assertOk()->assertJsonPath('status', 'no_data')
            ->assertJsonPath('insights', null);
        $this->postJson(self::ENDPOINT)->assertOk()->assertJsonPath('status', 'no_data')->assertJsonPath('insights', null)
            ->assertJsonStructure(['report' => ['totals', 'daily']]);
        Http::assertNothingSent();
    }

    public function test_deterministic_report_reconciles_dst_partial_days_utc_and_queue_priority(): void
    {
        Http::fake();
        $admin = $this->signIn();
        [$profile, $customer] = $this->parties();
        $this->booking($profile, $customer, '2021-10-28 20:59:59');
        $this->booking($profile, $customer, '2021-10-28 21:00:00');
        $this->booking($profile, $customer, '2021-10-29 21:59:59');
        $this->booking($profile, $customer, '2021-10-29 22:00:00');
        $this->travelTo(CarbonImmutable::parse('2026-12-02T08:59:59Z'));
        DB::transaction(fn () => app(RecordMarketplaceActivity::class)->record('provider.approved', 'providers', $profile, $admin->id, 'pending', 'approved'));
        $this->travelTo(CarbonImmutable::parse('2026-12-02T09:30:00Z'));
        $this->booking($profile, $customer, '2026-12-02 09:29:59', '2026-12-02 09:29:59');
        $this->booking($profile, $customer, '2026-12-02 09:30:00', '2026-12-03 09:30:00');

        $historic = ['date_from' => '2021-10-29', 'date_to' => '2021-10-30'];
        $batchPath = '/api/admin/analytics/batch?';
        $batch = $this->getJson($batchPath.http_build_query($historic + ['kpi_ids' => ['new_bookings']]))->assertOk();
        $history = $this->getJson(self::ENDPOINT.'?'.http_build_query($historic))->assertOk()
            ->assertJsonPath('report.evidence.new_bookings.value', 3)
            ->assertJsonPath('report.evidence.new_bookings.drill_down.filters.created_from', '2021-10-28T21:00:00Z');
        $this->assertSame($batch->json('kpis.new_bookings'), $history->json('report.evidence.new_bookings'));
        $this->assertSame($batch->json('period'), $history->json('report.period'));

        $report = $this->getJson(self::ENDPOINT.'?date_from=2026-12-02&date_to=2026-12-02')->assertOk()
            ->assertJsonPath('report.as_of', '2026-12-02T09:30:00Z')
            ->assertJsonPath('report.period.is_partial', true)
            ->assertJsonPath('report.evidence.new_bookings.value', 1)
            ->assertJsonPath('report.evidence.new_bookings.comparison.percent_change', null)
            ->assertJsonPath('report.evidence.recorded_admin_actions.value', 1)
            ->assertJsonPath('report.findings.0.priority', 'high')->assertJsonPath('report.findings.1.priority', 'medium')
            ->assertJsonPath('report.findings.2.priority', 'normal');
        $queue = $this->getJson('/api/admin/work-queue?view=smart&as_of='.rawurlencode($report->json('report.as_of')))->assertOk();
        foreach (['past_start_pending_bookings', 'upcoming_pending_bookings', 'pending_providers'] as $id) {
            $this->assertSame($queue->json('counts.by_type.'.$id), $report->json('report.evidence.'.$id.'.value'));
        }
        $path = $report->json('report.findings.0.destination');
        $this->getJson('/api/admin'.$path['path'].'?'.http_build_query($path['filters']))->assertOk()->assertJsonPath('total', 1);
        Http::assertNothingSent();
    }

    public function test_hybrid_shapes_minimal_input_and_preserves_legacy_response(): void
    {
        $admin = $this->signIn();
        [$profile, $customer] = $this->parties();
        $this->travelTo(CarbonImmutable::parse('2026-12-02T09:30:00Z'));
        $this->booking($profile, $customer, '2026-12-02 09:00:00');
        Http::fake([self::PROVIDER => Http::sequence()
            ->push($this->providerBody($this->advice()))
            ->push($this->providerBody(['summary' => 'Legacy', 'observations' => ['Observed'], 'recommended_actions' => ['Review']]))]);

        $this->postJson(self::ENDPOINT, ['mode' => 'hybrid'])->assertOk()
            ->assertJsonPath('status', 'generated')->assertJsonPath('insights.origin', 'ai')
            ->assertJsonPath('insights.summary.evidence_id', 'pending_providers')
            ->assertJsonPath('report.evidence.pending_providers.value', 1);
        $this->postJson(self::ENDPOINT, ['mode' => 'hybrid', 'date_from' => '2026-11-03', 'date_to' => '2026-12-02'])
            ->assertOk()->assertJsonPath('status', 'cooldown')->assertJsonPath('insights', null);
        $this->postJson(self::ENDPOINT)->assertOk()->assertJsonPath('status', 'generated')
            ->assertJsonPath('insights.summary', 'Legacy')->assertJsonPath('insights.observations.0', 'Observed')
            ->assertJsonStructure(['report' => ['totals', 'daily']]);
        $this->assertSame([], DB::table('cache_locks')->where('key', 'like', '%'.$this->lockKey($admin->id).'%')->get()->all());
        Http::assertSentCount(2);
        Http::assertSent(function (Request $request): bool {
            if ($request['text']['format']['name'] !== 'admin_hybrid_insights') {
                return false;
            }
            $input = json_decode($request['input'], true, flags: JSON_THROW_ON_ERROR);
            $this->assertSame(['period', 'as_of', 'evidence'], array_keys($input));
            $this->assertSame(['value', 'previous', 'scope'], array_keys($input['evidence']['pending_providers']));
            $this->assertStringNotContainsString('Fixture confidential', $request['input']);
            $this->assertFalse($request['store']);
            $this->assertArrayNotHasKey('tools', $request->data());

            return true;
        });
    }

    public function test_calculation_errors_are_partial_and_never_replaced_with_zero(): void
    {
        $this->signIn();
        $this->parties();
        Http::fake();
        Log::spy();
        $analytics = Mockery::mock(AnalyticsReport::class);
        $analytics->shouldReceive('bookingCount')->twice()->andThrow(new RuntimeException('private database detail'));
        $this->app->instance(AnalyticsReport::class, $analytics);
        $this->getJson(self::ENDPOINT)->assertOk()->assertJsonPath('report.state', 'partial')
            ->assertJsonPath('report.evidence.new_bookings.state', 'error')
            ->assertJsonPath('report.evidence.new_bookings.value', null)
            ->assertJsonPath('report.evidence.new_bookings.comparison.percent_change', null)
            ->assertJsonPath('report.evidence.pending_providers.value', 1)
            ->assertDontSee('private database detail');
        Http::assertNothingSent();
    }

    public function test_hybrid_fallbacks_reject_bad_evidence_and_release_locks(): void
    {
        $admin = $this->signIn();
        $this->parties();
        $this->travelTo(CarbonImmutable::parse('2026-12-02T09:30:00Z'));
        $calls = 0;
        Http::fake([self::PROVIDER => function (Request $request) use (&$calls) {
            return match (++$calls) {
                1 => Http::response($this->providerBody($this->advice('unsupported_revenue'))),
                2 => Http::response($this->providerBody(['summary' => 'invalid'])),
                3 => Http::failedConnection('sensitive provider timeout')($request),
                4 => Http::response(['error' => 'private provider detail'], 503),
                default => Http::response($this->providerBody($this->advice())),
            };
        }]);

        foreach (['invalid_response', 'invalid_response', 'unavailable', 'unavailable', 'generated'] as $state) {
            $response = $this->postJson(self::ENDPOINT, ['mode' => 'hybrid'])
                ->assertOk()->assertJsonPath('status', $state)
                ->assertJsonPath('report.evidence.pending_providers.value', 1)
                ->assertDontSee('sensitive provider timeout')->assertDontSee('private provider detail');
            if ($state !== 'generated') {
                $response->assertJsonPath('insights', null);
            }
            $this->assertDatabaseMissing('cache_locks', ['key' => Cache::store('database')->getStore()->getPrefix().$this->lockKey($admin->id)]);
        }
        config(['services.openai.key' => null]);
        $this->postJson(self::ENDPOINT, ['mode' => 'hybrid'])->assertTooManyRequests();
        $this->travel(61)->seconds();
        $this->postJson(self::ENDPOINT, ['mode' => 'hybrid', 'date_from' => '2026-12-01', 'date_to' => '2026-12-02'])
            ->assertOk()->assertJsonPath('status', 'unavailable')->assertJsonPath('insights', null);
        $this->assertSame(5, $calls);
    }

    public function test_overlapping_generation_uses_an_independent_mysql_session_and_expired_locks_recover(): void
    {
        $db = DB::connection();
        $environment = Env::getRepository();
        $approvedPort = $environment->get('CONCURRENCY_TEST_DB_PORT');
        $approvedSchema = $environment->get('CONCURRENCY_TEST_DB_DATABASE');
        $approvedServer = $environment->get('CONCURRENCY_TEST_DB_SERVER_UUID');

        if ($approvedPort === null && $approvedSchema === null && $approvedServer === null) {
            $approvedPort = '3307';
            $approvedSchema = 'marketplace_app_test';
        } else {
            $this->assertTrue(
                $approvedPort !== null && $approvedSchema !== null && $approvedServer !== null
                    && preg_match('/\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/i', $approvedServer) === 1,
                'An isolated target requires an approved port, schema and MySQL server UUID.'
            );
        }

        $port = filter_var($approvedPort, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]);
        $this->assertNotFalse($port, 'The approved MySQL port is invalid.');
        $this->assertTrue(
            preg_match('/\Amarketplace_app(?:_[a-z0-9]+)*_test\z/', $approvedSchema) === 1,
            'The approved MySQL schema must be a marketplace test schema.'
        );
        $this->assertTrue(app()->environment('testing'));
        $this->assertSame('mysql', $db->getDriverName());
        $this->assertSame('127.0.0.1', $db->getConfig('host'));

        $server = $db->selectOne('SELECT CONNECTION_ID() id, VERSION() version, @@version_comment edition,
            @@port port, DATABASE() schema_name, @@server_uuid server_uuid, CURRENT_USER() account,
            CURRENT_ROLE() active_role, @@partial_revokes literal_schemas', [], false);
        $this->assertSame('8.0.46', $server->version);
        $this->assertMatchesRegularExpression('/\AMySQL (Community|Enterprise) Server\b/', $server->edition);
        $this->assertSame($port, (int) $server->port, 'The connected MySQL port is not approved.');
        $this->assertSame($approvedSchema, $server->schema_name, 'The connected MySQL schema is not approved.');
        if ($approvedServer !== null) {
            $this->assertSame(strtolower($approvedServer), $server->server_uuid, 'The connected MySQL instance is not approved.');
        }
        $this->assertSame('NONE', $server->active_role);

        // MySQL interprets unescaped schema underscores as wildcards unless partial revokes are enabled.
        $grantSchema = $server->literal_schemas ? $approvedSchema : str_replace('_', '\_', $approvedSchema);
        $schemaGrant = '/\AGRANT [A-Z_, ]+ ON \x60?'.preg_quote($grantSchema, '/').'\x60?\.\* TO /';
        $hasSchemaGrant = false;
        foreach ($db->select('SHOW GRANTS FOR CURRENT_USER', [], false) as $grantRow) {
            $grant = array_values((array) $grantRow)[0];
            $this->assertFalse(str_contains($grant, ' WITH GRANT OPTION'), 'The test account can delegate privileges.');
            if (str_starts_with($grant, 'GRANT USAGE ON *.* TO ')) {
                continue;
            }

            $this->assertTrue(preg_match($schemaGrant, $grant) === 1, 'The test account has a grant outside the approved schema.');
            $hasSchemaGrant = true;
        }
        $this->assertTrue($hasSchemaGrant, 'The test account lacks an approved schema grant.');
        $secondary = DB::build($db->getConfig() + ['name' => 'hybrid-lock-probe']);
        $probe = $secondary->selectOne('SELECT CONNECTION_ID() id, @@port port, DATABASE() schema_name,
            @@server_uuid server_uuid, CURRENT_USER() account, CURRENT_ROLE() active_role', [], false);
        $this->assertSame(
            [$port, $approvedSchema, $server->server_uuid, $server->account, 'NONE'],
            [(int) $probe->port, $probe->schema_name, $probe->server_uuid, $probe->account, $probe->active_role]
        );
        $this->assertNotSame((int) $server->id, (int) $probe->id);
        $this->travelTo(CarbonImmutable::parse('2026-12-02T09:30:00Z'));
        $adminId = random_int(1000000, 2000000);
        $key = $this->lockKey($adminId);
        $cache = Cache::store('database');
        $store = $cache->getStore();
        $originalConnection = $store->getLockConnection();
        $report = [
            'period' => ['date_from' => '2026-11-03', 'date_to' => '2026-12-02'],
            'as_of' => '2026-12-02T09:30:00Z',
            'state' => 'available',
            'evidence' => ['pending_providers' => ['state' => 'available', 'value' => 1, 'scope' => 'snapshot']],
        ];
        $generator = app(GenerateAdminInsights::class);
        $expired = $cache->lock($key, 45);
        $this->assertTrue($expired->get());
        $this->travel(46)->seconds();
        $calls = 0;
        Http::fake([self::PROVIDER => function () use (&$calls, $store, $secondary, $originalConnection, $expired, $generator, $report, $adminId) {
            $calls++;
            $this->assertSame(1, $calls, 'A competing generation reached the provider.');
            $this->assertFalse($expired->release());
            $store->setLockConnection($secondary);
            try {
                $this->assertSame(['status' => 'busy', 'insights' => null], $generator->generateHybrid($report, $adminId));
            } finally {
                $store->setLockConnection($originalConnection);
            }

            return Http::response($this->providerBody($this->advice()));
        }]);

        try {
            $this->assertSame('generated', $generator->generateHybrid($report, $adminId)['status']);
            $this->assertDatabaseMissing('cache_locks', ['key' => $store->getPrefix().$key]);
            $this->assertSame('cooldown', $generator->generateHybrid($report, $adminId)['status']);
            Http::assertSentCount(1);
        } finally {
            $cache->forget($key.':recent');
            $expired->release();
            $secondary->disconnect();
        }
    }

    private function lockKey(int $adminId): string
    {
        return 'admin-hybrid:'.hash('sha256', "{$adminId}:2026-11-03:2026-12-02");
    }

    private function providerBody(array $advice): array
    {
        return ['status' => 'completed', 'output' => [['type' => 'message', 'content' => [
            ['type' => 'output_text', 'text' => json_encode($advice, JSON_THROW_ON_ERROR)],
        ]]]];
    }

    private function advice(string $id = 'pending_providers'): array
    {
        return ['summary' => ['evidence_id' => $id, 'text' => 'Review the provider queue.'], 'interpretations' => [], 'follow_up' => [], 'questions' => []];
    }

    private function signIn(): User
    {
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);

        return $admin;
    }

    private function parties(): array
    {
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider'])->id,
            'display_name' => 'Fixture confidential', 'slug' => 'hybrid-fixture', 'city' => 'Amman', 'approval_status' => 'pending',
        ]);
        $profile->save();

        return [$profile, User::factory()->create(['role' => 'customer'])];
    }

    private function booking(ProviderProfile $profile, User $customer, string $created, ?string $starts = null): void
    {
        (new Booking)->forceFill([
            'provider_profile_id' => $profile->id, 'customer_id' => $customer->id, 'status' => 'pending',
            'reference' => 'hybrid-'.fake()->unique()->bothify('########'), 'created_at' => $created, 'starts_at' => $starts,
            'total_amount' => 25, 'subtotal_amount' => 25, 'agreed_scope' => 'Fixture confidential',
        ])->save();
    }
}
