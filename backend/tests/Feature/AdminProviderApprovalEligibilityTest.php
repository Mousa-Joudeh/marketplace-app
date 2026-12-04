<?php

namespace Tests\Feature;

use App\Actions\Admin\ReviewProvider;
use App\Actions\Admin\UpdateUserStatus;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Mockery;
use PHPUnit\Framework\Attributes\DataProvider;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class AdminProviderApprovalEligibilityTest extends TestCase
{
    use DatabaseTransactions;

    private const REASON = 'Reviewed the provider profile and supporting information.';

    private const INELIGIBLE = 'This provider account is not eligible for the requested decision.';

    // Separate sessions must be able to see the fixtures before either action starts.
    protected function connectionsToTransact(): array
    {
        return $this->name() === 'test_concurrent_approval_and_suspension_serialize_on_the_account' ? [] : [null];
    }

    public static function eligibilityCases(): array
    {
        return [
            'active approval' => ['active', 'approved', true],
            'active rejection' => ['active', 'rejected', true],
            'suspended approval' => ['suspended', 'approved', false],
            'suspended rejection' => ['suspended', 'rejected', true],
            'deleted account approval' => ['deleted', 'approved', false],
            'deleted account rejection' => ['deleted', 'rejected', false],
            'incorrect role approval' => ['customer', 'approved', false],
            'incorrect role rejection' => ['customer', 'rejected', false],
            'unsupported status approval' => ['unsupported', 'approved', false],
            'unsupported status rejection' => ['unsupported', 'rejected', false],
        ];
    }

    #[DataProvider('eligibilityCases')]
    public function test_provider_eligibility_and_audit(string $state, string $decision, bool $allowed): void
    {
        config(['app.debug' => false]);
        $admin = $this->signIn();
        [$account, $profile] = $this->provider(
            status: $state === 'suspended' ? 'suspended' : 'active',
            role: $state === 'customer' ? 'customer' : 'provider',
        );
        if ($state === 'deleted') {
            $account->delete();
        }
        if ($state === 'unsupported') {
            // MySQL stores the enum error value when an invalid literal is written with IGNORE.
            DB::update('UPDATE IGNORE users SET status = ? WHERE id = ?', ['unsupported', $account->id]);
            $this->assertSame('', $account->fresh()->status);
        }
        $accountBefore = $account->fresh()->getRawOriginal();
        $profileBefore = $profile->fresh()->getRawOriginal();
        Log::shouldReceive('channel')->with('single')->never();

        $response = $this->patchJson($this->approvalUrl($profile->id), ['status' => $decision, 'reason' => self::REASON]);
        if ($allowed) {
            $response->assertOk()->assertExactJson(['data' => ['id' => $profile->id, 'approval_status' => $decision]]);
            $this->assertSame($decision, $profile->fresh()->approval_status);
            $this->assertNotNull($profile->fresh()->reviewed_at);
            $event = MarketplaceActivityEvent::where('subject_id', $profile->id)->where('event_type', 'provider.'.$decision)->sole();
            $this->assertSame($admin->id, $event->actor_id);
            $this->assertSame(['revision' => 0, 'reason' => self::REASON, 'evidence' => []], $event->provider_review_context);
            $this->assertStringNotContainsString(self::REASON, $event->getRawOriginal('provider_review_context'));
        } else {
            $response->assertConflict()->assertExactJson(['message' => self::INELIGIBLE]);
            $this->assertSame($profileBefore, $profile->fresh()->getRawOriginal());
        }
        $this->assertSame($accountBefore, $account->fresh()->getRawOriginal());
    }

    public function test_existing_auth_validation_and_profile_errors_are_preserved(): void
    {
        [$account, $profile] = $this->provider();
        $url = $this->approvalUrl($profile->id);
        $body = ['status' => 'approved', 'reason' => self::REASON];
        Log::shouldReceive('channel')->with('single')->never();

        $this->patchJson($url, $body)->assertUnauthorized();
        $this->actingAs($account);
        $this->patchJson($url, $body)->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'suspended']));
        $this->patchJson($url, $body)->assertForbidden();
        $this->signIn();
        $this->patchJson($url, ['status' => 'approved'])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->patchJson($url, ['status' => 'pending', 'reason' => str_repeat('x', 1001)])
            ->assertUnprocessable()->assertJsonValidationErrors(['status', 'reason']);
        $this->patchJson($this->approvalUrl(0), $body)->assertNotFound();
        $profile->forceFill(['approval_status' => 'approved'])->save();
        $this->patchJson($url, $body)->assertConflict()
            ->assertJsonPath('message', 'Only pending providers can be reviewed.');
        $profile->delete();
        $this->patchJson($url, $body)->assertNotFound();
    }

    public function test_suspended_provider_remains_in_queue_and_kpi_and_can_be_reviewed_after_restoration(): void
    {
        $this->signIn();
        [$account, $profile] = $this->provider('suspended');
        $url = $this->approvalUrl($profile->id);
        $decision = ['status' => 'approved', 'reason' => self::REASON];
        $audit = Mockery::mock(LoggerInterface::class);
        Log::shouldReceive('channel')->once()->with('single')->andReturn($audit);
        $audit->shouldReceive('info')->once()->with('User account status changed', Mockery::type('array'));

        $this->patchJson($url, $decision)->assertConflict();
        $this->getJson('/api/admin/work-queue?view=smart')->assertOk()
            ->assertJsonPath('counts.by_type.pending_providers', 1)
            ->assertJsonPath('items.data.0.id', $profile->id);
        $this->getJson('/api/admin/analytics/batch?kpi_ids[]=pending_providers')->assertOk()
            ->assertJsonPath('kpis.pending_providers.value', 1);

        $this->patchJson('/api/admin/users/'.$account->id.'/status', ['status' => 'active', 'reason' => self::REASON])->assertOk();
        $this->patchJson($url, $decision)->assertOk()->assertJsonPath('data.approval_status', 'approved');
        $this->getJson('/api/admin/dashboard')->assertOk()->assertJsonPath('metrics.pending_providers', 0);
    }

    public static function executionOrders(): array
    {
        return [
            'approval first' => [true],
            'suspension first' => [false],
            'failure after first commit' => [true, true],
        ];
    }

    #[DataProvider('executionOrders')]
    public function test_concurrent_approval_and_suspension_serialize_on_the_account(bool $approvalFirst, bool $simulateFailure = false): void
    {
        $connection = DB::connection();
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
        $this->assertSame('mysql', $connection->getDriverName());
        $this->assertSame('127.0.0.1', $connection->getConfig('host'));

        $server = $connection->selectOne('SELECT CONNECTION_ID() id, VERSION() version, @@version_comment edition,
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
        foreach ($connection->select('SHOW GRANTS FOR CURRENT_USER', [], false) as $grantRow) {
            $grant = array_values((array) $grantRow)[0];
            $this->assertFalse(str_contains($grant, ' WITH GRANT OPTION'), 'The test account can delegate privileges.');
            if (str_starts_with($grant, 'GRANT USAGE ON *.* TO ')) {
                continue;
            }

            $this->assertTrue(preg_match($schemaGrant, $grant) === 1, 'The test account has a grant outside the approved schema.');
            $hasSchemaGrant = true;
        }
        $this->assertTrue($hasSchemaGrant, 'The test account lacks an approved schema grant.');
        $this->assertSame(0, $connection->transactionLevel());

        Log::shouldReceive('channel')->with('single')->times($approvalFirst ? 0 : 1)->andReturn(new NullLogger);
        [$account, $profile] = $this->provider();
        $account->forceFill(['email_verified_at' => now()])->saveOrFail();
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
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $second = $approvalFirst ? 'suspend' : 'approve';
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
        $worker = $this->raceWorker($second, $admin->id, $account->id, $profile->id, $workerEnvironment);
        $workerConnection = null;
        $firstTable = $approvalFirst ? 'provider_profiles' : 'users';
        $events = $connection->table('marketplace_activity_events')->where('actor_id', $admin->id)
            ->where(fn ($subjects) => $subjects
                ->where(['subject_type' => 'users', 'subject_id' => $account->id, 'event_type' => 'account.suspended'])
                ->orWhere(fn ($profileEvents) => $profileEvents->where([
                    'subject_type' => 'providers', 'subject_id' => $profile->id, 'event_type' => 'provider.approved',
                ])));

        try {
            $connection->beforeExecuting(function (string $sql) use ($firstTable, $worker, &$workerConnection, $server, $connection): void {
                if ($workerConnection !== null || ! str_starts_with($sql, 'update `'.$firstTable.'`')) {
                    return;
                }

                $worker->start();
                $output = '';
                $ready = $worker->waitUntil(function (string $type, string $chunk) use (&$output, &$workerConnection): bool {
                    $output .= $chunk;
                    if (preg_match('/^CONNECTION=(\d+)\R/m', $output, $matches)) {
                        $workerConnection = (int) $matches[1];
                    }

                    return $workerConnection !== null;
                });
                $this->assertTrue($ready, 'The second MySQL session did not start.');
                $this->assertNotSame((int) $server->id, $workerConnection);

                $deadline = microtime(true) + 5;
                do {
                    $processes = $connection->select('SHOW FULL PROCESSLIST');
                    foreach ($processes as $process) {
                        $statement = strtolower($process->Info ?? '');
                        if ((int) $process->Id === $workerConnection && str_contains($statement, 'from `users`')
                            && (str_contains($statement, 'for update') || str_contains($statement, 'lock in share mode'))) {
                            return;
                        }
                    }
                    usleep(20000);
                } while ($worker->isRunning() && microtime(true) < $deadline);

                $this->fail('The second session did not reach its account lock while the first transaction held the row.');
            });

            if ($approvalFirst) {
                $review = app(ReviewProvider::class)->execute((string) $profile->id, $admin->id, 'approved', self::REASON, 1);
                $this->assertSame('approved', $review->approval_status);
            } else {
                $suspended = app(UpdateUserStatus::class)->execute((string) $account->id, $admin->id, 'suspended', self::REASON);
                $this->assertSame('suspended', $suspended->status);
            }

            $this->assertNotNull($workerConnection);
            if ($simulateFailure) {
                throw new \RuntimeException('Simulated verification failure after the first commit.');
            }
            $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
            $this->assertStringContainsString($approvalFirst ? 'RESULT=suspended' : 'RESULT=409', $worker->getOutput());
            $this->assertSame('suspended', $account->fresh()->status);
            $this->assertSame($approvalFirst ? 'approved' : 'pending', $profile->fresh()->approval_status);
        } catch (\RuntimeException $error) {
            if (! $simulateFailure || $error->getMessage() !== 'Simulated verification failure after the first commit.') {
                throw $error;
            }
        } finally {
            if ($worker->isStarted()) {
                if ($worker->isRunning()) {
                    $worker->stop(1);
                }
                $worker->wait();
            }
            $workerConnection = 0;
            (clone $events)->delete();
            $disk->delete($key);
            $profile->forceDelete();
            $account->forceDelete();
            $admin->forceDelete();
        }
        $this->assertFalse($events->exists());
    }

    private function raceWorker(string $operation, int $adminId, int $accountId, int $providerId, array $workerEnvironment): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
            $db = $app->make('db')->connection();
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
            Illuminate\Support\Facades\Log::shouldReceive('channel')->with('single')->andReturn(new Psr\Log\NullLogger);
            echo 'CONNECTION='.$server->id.PHP_EOL;
            [, $operation, $adminId, $accountId, $providerId] = $argv;
            try {
                $result = $operation === 'approve'
                    ? $app->make(App\Actions\Admin\ReviewProvider::class)->execute($providerId, (int) $adminId, 'approved', 'Concurrent review', 1)
                        ->approval_status
                    : $app->make(App\Actions\Admin\UpdateUserStatus::class)->execute($accountId, (int) $adminId, 'suspended', 'Concurrent suspension')
                        ->status;
            } catch (Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $error) {
                $result = $error->getStatusCode();
            }
            echo 'RESULT='.$result.PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', $operation, (string) $adminId, (string) $accountId, (string) $providerId], base_path(), env: $workerEnvironment, timeout: 15);
    }

    private function signIn(): User
    {
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);

        return $admin;
    }

    private function provider(string $status = 'active', string $role = 'provider'): array
    {
        $account = User::factory()->create(compact('role', 'status'));
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => $account->id,
            'display_name' => 'Review Test Studio',
            'slug' => 'review-test-studio-'.$account->id,
            'city' => 'Amman',
            'approval_status' => 'pending',
        ]);
        $profile->save();

        return [$account, $profile];
    }

    private function approvalUrl(int $id): string
    {
        return '/api/admin/providers/'.$id.'/approval';
    }
}
