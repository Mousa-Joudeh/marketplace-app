<?php

namespace Tests\Feature;

use App\Actions\Admin\ReviewProvider;
use App\Actions\Fortify\CreateNewUser;
use App\Models\Booking;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\Space;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Psr\Log\NullLogger;
use Symfony\Component\Process\Process;
use Tests\Feature\Customer\CustomerBookingAccessTest;
use Tests\TestCase;

class AdminMarketplaceActivityTest extends TestCase
{
    use DatabaseTransactions;

    private const ACTIVITY = '/api/admin/activity';

    private const AUDIT = '/api/admin/audit-log';

    private const REASON = 'A private administrative rationale';

    protected function connectionsToTransact(): array
    {
        return $this->name() === 'test_concurrent_provider_decisions_record_only_the_committed_winner' ? [] : [null];
    }

    public function test_all_verified_write_paths_emit_only_bounded_committed_events(): void
    {
        Log::shouldReceive('channel')->with('single')->andReturn(new NullLogger);
        $admin = $this->signIn();
        $registration = app(CreateNewUser::class)->create([
            'name' => 'Registered customer', 'email' => 'activity-registration@example.test',
            'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
        ]);
        $accountUrl = '/api/admin/users/'.$registration->id.'/status';
        $this->patchJson($accountUrl, $this->decision('suspended'))->assertOk();
        $this->patchJson($accountUrl, $this->decision('suspended'))->assertConflict();
        $this->patchJson($accountUrl, $this->decision('active'))->assertOk();
        $this->patchJson($accountUrl, $this->decision('suspended'))->assertOk();

        [$approved, $rejected] = [$this->provider(), $this->provider()];
        $this->patchJson('/api/admin/providers/'.$approved->id.'/approval', $this->decision('approved'))->assertOk();
        $this->patchJson('/api/admin/providers/'.$approved->id.'/approval', $this->decision('rejected'))->assertConflict();
        $this->patchJson('/api/admin/providers/'.$rejected->id.'/approval', $this->decision('rejected'))->assertOk();

        $category = $this->postJson('/api/admin/categories', ['name' => 'Capture taxonomy', 'slug' => 'capture-taxonomy', 'is_active' => true])
            ->assertCreated()->json('data.id');
        $this->patchJson('/api/admin/categories/'.$category, ['is_active' => false])->assertOk();
        $this->patchJson('/api/admin/categories/'.$category, ['is_active' => false, 'description' => 'not a status event'])->assertOk();
        $this->patchJson('/api/admin/categories/'.$category, ['is_active' => true])->assertOk();
        $disposable = $this->postJson('/api/admin/categories', ['name' => 'Disposable taxonomy', 'slug' => 'disposable-taxonomy'])
            ->assertCreated()->json('data.id');
        $this->deleteJson('/api/admin/categories/'.$disposable)->assertNoContent();

        $space = (new Space)->forceFill([
            'provider_profile_id' => $approved->id, 'category_id' => $category, 'title' => 'Fixture listing', 'slug' => 'activity-space',
            'hourly_rate' => 30, 'address' => 'Fixture address', 'city' => 'Amman', 'capacity' => 3, 'status' => 'draft',
        ]);
        $space->save();
        $catalog = '/api/admin/catalog/spaces/'.$space->id.'/status';
        $this->patchJson($catalog, $this->decision('published'))->assertOk();
        $this->patchJson($catalog, $this->decision('hidden'))->assertOk();

        $booking = (new Booking)->forceFill([
            'customer_id' => $registration->id, 'provider_profile_id' => $approved->id, 'reference' => 'ACTIVITY-REVIEW',
            'status' => 'pending', 'subtotal_amount' => 25, 'total_amount' => 25, 'agreed_scope' => 'Fixture',
        ]);
        $booking->save();
        $review = (new Review)->forceFill(['booking_id' => $booking->id, 'rating' => 3, 'status' => 'published']);
        $review->save();
        $this->patchJson('/api/admin/reviews/'.$review->id.'/status', $this->decision('hidden'))->assertOk();
        $this->assertSame(self::REASON, $review->fresh()->moderation_reason);

        $events = MarketplaceActivityEvent::query()->orderBy('id')->get();
        $this->assertSame([
            'user.registered', 'account.suspended', 'account.reactivated', 'account.suspended',
            'provider.approved', 'provider.rejected', 'category.created', 'category.status_changed',
            'category.status_changed', 'category.created', 'category.deleted', 'catalog.published', 'catalog.hidden', 'review.status_changed',
        ], $events->pluck('event_type')->all());
        $this->assertSame((string) $registration->id, (string) $events->first()->actor_id);
        $this->assertSame((string) $admin->id, (string) $events->last()->actor_id);
        $this->assertSame(['to' => 'hidden', 'from' => 'published'], $events->last()->metadata);

        $feed = $this->getJson(self::ACTIVITY.'?type=category.deleted')->assertOk()
            ->assertJsonPath('data.0.destination', null)->assertJsonMissingPath('data.0.actor_id');
        $this->assertCount(1, $feed->json('data'));
        $this->getJson(self::AUDIT.'?actor_id='.$admin->id)->assertOk()->assertJsonCount(13, 'data')
            ->assertJsonPath('data.0.actor_id', (string) $admin->id)
            ->assertDontSee(self::REASON)->assertDontSee('activity-registration@example.test')->assertDontSee('creation_key');
    }

    public function test_failed_event_persistence_rolls_back_business_write_and_skips_success_log(): void
    {
        $this->signIn();
        $profile = $this->provider();
        MarketplaceActivityEvent::creating(fn (): bool => false);
        Log::shouldReceive('channel')->with('single')->never();
        Log::shouldReceive('error')->once();
        $this->patchJson('/api/admin/providers/'.$profile->id.'/approval', $this->decision('approved'))->assertStatus(500);
        $this->assertSame('pending', $profile->fresh()->approval_status);
        $this->assertDatabaseCount('marketplace_activity_events', 0);

        try {
            app(CreateNewUser::class)->create([
                'name' => 'Rollback', 'email' => 'activity-rollback@example.test',
                'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
            ]);
            $this->fail('The registration should have rolled back.');
        } catch (\LogicException) {
            $this->assertDatabaseMissing('users', ['email' => 'activity-rollback@example.test']);
        }
    }

    public function test_creation_identity_is_unique(): void
    {
        $user = app(CreateNewUser::class)->create([
            'name' => 'Unique family', 'email' => 'activity-unique@example.test',
            'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
        ]);
        try {
            DB::transaction(fn () => app(RecordMarketplaceActivity::class)->record('user.registered', 'users', $user, $user->id));
            $this->fail('A duplicate creation event must be rejected.');
        } catch (UniqueConstraintViolationException) {
            $this->assertDatabaseCount('marketplace_activity_events', 1);
        }
    }

    public function test_feed_validates_filters_and_paginates_across_microseconds_without_extra_record_queries(): void
    {
        $this->getJson(self::ACTIVITY)->assertUnauthorized();
        $this->getJson(self::AUDIT)->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'customer']))->getJson(self::AUDIT)->assertForbidden();
        $admin = $this->signIn();
        $profile = $this->provider();
        foreach ([
            '?cursor=invalid', '?type=financial.refund', '?subject_id=1', '?search=18446744073709551616',
            '?from=2026-01-01T00:00:00Z&before=2026-12-01T00:00:00Z', '?actor_id=1', '?per_page=51',
        ] as $query) {
            $this->getJson(self::ACTIVITY.$query)->assertUnprocessable();
        }
        $this->getJson(self::AUDIT.'?type=user.registered')->assertUnprocessable();
        $this->getJson(self::ACTIVITY)->assertOk()->assertJsonCount(0, 'data')
            ->assertJsonPath('coverage.historical_coverage', 'unavailable');

        $ids = [];
        foreach (['100000', '100000', '200000'] as $micros) {
            $this->travelTo(CarbonImmutable::parse('2026-12-02T10:00:00.'.$micros.'Z'));
            DB::transaction(fn () => app(RecordMarketplaceActivity::class)->record('provider.approved', 'providers', $profile, $admin->id, 'pending', 'approved'));
            $ids[] = (string) MarketplaceActivityEvent::query()->orderByDesc('id')->value('id');
        }
        $this->travelTo(CarbonImmutable::parse('2026-12-02T10:00:01Z'));
        $path = self::ACTIVITY.'?'.http_build_query([
            'per_page' => 1, 'sort' => 'oldest', 'category' => 'providers', 'subject_type' => 'providers', 'subject_id' => $profile->id,
        ]);
        $page = $this->getJson($path)->assertOk()->assertJsonPath('data.0.id', $ids[0])
            ->assertJsonPath('data.0.occurred_at', '2026-12-02T10:00:00.100000Z');
        $this->json('GET', $path, ['cursor' => 'e30'])->assertOk()->assertJsonPath('data.0.id', $ids[0]);
        $second = $this->getJson($page->json('next_page_url'))->assertOk()->assertJsonPath('data.0.id', $ids[1])
            ->assertJsonPath('before', $page->json('before'));
        $this->getJson($second->json('next_page_url'))->assertOk()->assertJsonPath('data.0.id', $ids[2])
            ->assertJsonPath('next_page_url', null);
        $this->getJson($second->json('prev_page_url'))->assertOk()->assertJsonPath('data.0.id', $ids[0]);

        DB::enableQueryLog();
        try {
            $this->getJson(self::AUDIT.'?search='.$ids[0])->assertOk()->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.destination.path', '/providers/'.$profile->id);
            $this->getJson(self::AUDIT)->assertOk()->assertJsonCount(3, 'data');
            $this->assertCount(4, DB::getQueryLog());
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    }

    public function test_customer_workflow_audit_projections_and_pending_cancellation_queue_are_admin_only(): void
    {
        $admin = $this->signIn();
        [$customer, , $booking] = CustomerBookingAccessTest::reservation();
        $booking->forceFill(['cancellation_request' => [
            'state' => 'pending', 'source' => 'customer', 'private_metadata' => 'Must not be returned',
        ]])->saveOrFail();
        (new MarketplaceActivityEvent)->forceFill([
            'event_type' => 'customer.booking.request_cancellation', 'actor_id' => $customer->id,
            'subject_type' => 'bookings', 'subject_id' => $booking->id, 'occurred_at' => now()->subMinute(),
            'metadata' => ['before' => 'confirmed', 'after' => 'confirmed', 'private_metadata' => 'Must not be returned'],
        ])->saveOrFail();

        $this->getJson('/api/admin/bookings?cancellation_state=pending')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.cancellation_request.state', 'pending')
            ->assertJsonMissingPath('data.0.cancellation_request.private_metadata');
        $this->getJson('/api/admin/bookings?cancellation_state=rejected')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/bookings?cancellation_state=invalid')->assertUnprocessable();
        $event = 'customer.booking.request_cancellation';
        $this->getJson('/api/admin/audit-log?type='.$event)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.metadata.after', 'confirmed')->assertJsonMissingPath('data.0.metadata.private_metadata');
        $this->getJson('/api/admin/activity?type='.$event)->assertUnprocessable();
        $this->assertSame('admin', $admin->role);

        app('auth')->forgetGuards();
        $this->actingAs($customer, 'web')->getJson('/api/admin/audit-log?type='.$event)->assertForbidden();
        $this->getJson('/api/admin/bookings?cancellation_state=pending')->assertForbidden();
    }

    public function test_customer_suspension_revokes_sessions_and_rotates_remember_token(): void
    {
        $admin = $this->signIn();
        $customer = User::factory()->create();
        $token = $customer->getRememberToken();
        $session = bin2hex(random_bytes(20));
        DB::table('sessions')->insert([
            'id' => $session, 'user_id' => $customer->id, 'last_activity' => now()->timestamp, 'payload' => '',
        ]);

        $url = '/api/admin/users/'.$customer->id.'/status';
        $this->actingAs($admin, 'web')->patchJson($url, $this->decision('suspended'))->assertOk();
        $this->assertDatabaseMissing('sessions', ['id' => $session]);
        $this->assertNotSame($token, $customer->fresh()->getRememberToken());
        $this->patchJson($url, $this->decision('active'))->assertOk();
        $this->assertDatabaseMissing('sessions', ['id' => $session]);
    }

    public function test_concurrent_provider_decisions_record_only_the_committed_winner(): void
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
        $admin = $this->signIn();
        $profile = $this->provider();
        $profile->user->forceFill(['email_verified_at' => now()])->saveOrFail();
        $disk = Storage::fake('provider-evidence');
        $key = $profile->id.'/'.Str::lower((string) Str::ulid()).'.png';
        $image = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD14AAAAASUVORK5CYII=');
        $disk->put($key, $image);
        $profile->forceFill(['application_revision' => 1, 'provider_type' => 'individual', 'legal_name' => 'Synthetic identity']);
        $profile->setApplicationEvidence(null, ['identity' => [
            'key' => $key, 'mime_type' => 'image/png', 'size_bytes' => strlen($image),
            'sha256' => hash('sha256', $image), 'uploaded_at' => now()->toISOString(),
        ]]);
        $profile->saveOrFail();
        $workerEnvironment = [
            'APP_ENV' => 'testing',
            'DB_CONNECTION' => 'mysql',
            'DB_URL' => '',
            'DB_HOST' => '127.0.0.1',
            'DB_PORT' => (string) $port,
            'DB_DATABASE' => $approvedSchema,
            'DB_SOCKET' => '',
            'CONCURRENCY_TEST_DB_PORT' => (string) $port,
            'CONCURRENCY_TEST_DB_DATABASE' => $approvedSchema,
            'CONCURRENCY_TEST_DB_SERVER_UUID' => $server->server_uuid,
            'CONCURRENCY_TEST_DB_ACCOUNT' => $server->account,
        ];
        $worker = new Process([PHP_BINARY, '-r', <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
            $db = $app['db']->connection();
            $server = $db->selectOne('SELECT CONNECTION_ID() id, VERSION() version, @@version_comment edition,
                @@port port, DATABASE() schema_name, @@server_uuid server_uuid, CURRENT_USER() account,
                CURRENT_ROLE() active_role', [], false);
            if (!$app->environment('testing') || $db->getDriverName() !== 'mysql'
                || $db->getConfig('host') !== '127.0.0.1' || $server->version !== '8.0.46'
                || preg_match('/\AMySQL (Community|Enterprise) Server\b/', $server->edition) !== 1
                || (string) $server->port !== getenv('CONCURRENCY_TEST_DB_PORT')
                || $server->schema_name !== getenv('CONCURRENCY_TEST_DB_DATABASE')
                || $server->server_uuid !== getenv('CONCURRENCY_TEST_DB_SERVER_UUID')
                || $server->account !== getenv('CONCURRENCY_TEST_DB_ACCOUNT')
                || $server->active_role !== 'NONE') {
                exit(2);
            }
            echo 'CONNECTION='.$server->id.PHP_EOL;
            try {
                $app->make(App\Actions\Admin\ReviewProvider::class)->execute($argv[1], (int) $argv[2], 'rejected', 'Concurrent decision', 1);
                echo 'RESULT=accepted';
            } catch (Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $error) {
                echo 'RESULT='.$error->getStatusCode();
            }
            PHP, '--', (string) $profile->id, (string) $admin->id], base_path(), env: $workerEnvironment, timeout: 15);

        try {
            $db->beginTransaction();
            app(ReviewProvider::class)->execute((string) $profile->id, $admin->id, 'approved', self::REASON, 1);
            $worker->start();
            $buffer = '';
            $workerId = 0;
            $this->assertTrue($worker->waitUntil(function (string $type, string $chunk) use (&$buffer, &$workerId): bool {
                $buffer .= $chunk;
                if (preg_match('/^CONNECTION=(\d+)\R/m', $buffer, $match)) {
                    $workerId = (int) $match[1];
                }

                return $workerId !== 0;
            }));
            $this->assertNotSame((int) $server->id, $workerId);
            $deadline = microtime(true) + 5;
            $waiting = false;
            do {
                foreach ($db->select('SHOW FULL PROCESSLIST') as $process) {
                    if ((int) $process->Id === $workerId && str_contains(strtolower($process->Info ?? ''), 'for update')) {
                        $waiting = true;
                        break 2;
                    }
                }
                usleep(20000);
            } while ($worker->isRunning() && microtime(true) < $deadline);
            $this->assertTrue($waiting);
            $db->commit();
            $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
            $this->assertStringContainsString('RESULT=409', $worker->getOutput());
            $this->assertSame(['provider.approved'], MarketplaceActivityEvent::query()
                ->where('subject_type', 'providers')->where('subject_id', $profile->id)->pluck('event_type')->all());
            $this->assertSame(1, MarketplaceActivityEvent::query()->where('subject_type', 'providers')
                ->where('subject_id', $profile->id)->sole()->provider_review_context['revision']);
        } finally {
            $disk->delete($key);
            if ($db->transactionLevel() > 0) {
                $db->rollBack();
            }
            if ($worker->isStarted() && $worker->isRunning()) {
                $worker->stop(1);
            }
            MarketplaceActivityEvent::query()->where('subject_type', 'providers')->where('subject_id', $profile->id)->delete();
            $profile->forceDelete();
            User::query()->whereKey([$profile->user_id, $admin->id])->forceDelete();
        }
    }

    private function provider(): ProviderProfile
    {
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider', 'status' => 'active'])->id,
            'display_name' => 'Activity Provider', 'slug' => 'activity-'.fake()->unique()->uuid(), 'city' => 'Amman', 'approval_status' => 'pending',
        ]);
        $profile->save();

        return $profile;
    }

    private function signIn(): User
    {
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);

        return $admin;
    }

    private function decision(string $status): array
    {
        return ['status' => $status, 'reason' => self::REASON];
    }
}
