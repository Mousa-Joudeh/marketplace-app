<?php

namespace Tests\Feature;

use App\Actions\Admin\ReviewProvider;
use App\Actions\Admin\UpdateUserStatus;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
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
        if ($allowed) {
            $audit = Mockery::mock(LoggerInterface::class);
            Log::shouldReceive('channel')->once()->with('single')->andReturn($audit);
            $audit->shouldReceive('info')->once()->with('Provider approval decision', [
                'admin_id' => $admin->id,
                'provider_id' => $profile->id,
                'previous_status' => 'pending',
                'new_status' => $decision,
                'reason' => self::REASON,
            ]);
        } else {
            Log::shouldReceive('channel')->with('single')->never();
        }

        $response = $this->patchJson($this->approvalUrl($profile->id), ['status' => $decision, 'reason' => self::REASON]);
        if ($allowed) {
            $response->assertOk()->assertExactJson(['data' => ['id' => $profile->id, 'approval_status' => $decision]]);
            $this->assertSame($decision, $profile->fresh()->approval_status);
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
        Log::shouldReceive('channel')->twice()->with('single')->andReturn($audit);
        $audit->shouldReceive('info')->once()->with('User account status changed', Mockery::type('array'));
        $audit->shouldReceive('info')->once()->with('Provider approval decision', Mockery::type('array'));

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
        $server = $connection->selectOne('SELECT VERSION() AS version, @@port AS port, DATABASE() AS database_name, CONNECTION_ID() AS connection_id');
        $this->assertSame('8.0.46', $server->version);
        $this->assertSame(3307, (int) $server->port);
        $this->assertSame('marketplace_app_test', $server->database_name);
        $this->assertSame('127.0.0.1', $connection->getConfig('host'));
        $this->assertTrue(app()->environment('testing'));
        $this->assertSame(0, $connection->transactionLevel());

        Log::shouldReceive('channel')->once()->with('single')->andReturn(new NullLogger);
        [$account, $profile] = $this->provider();
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $second = $approvalFirst ? 'suspend' : 'approve';
        $worker = $this->raceWorker($second, $admin->id, $account->id, $profile->id);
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
                $this->assertNotSame((int) $server->connection_id, $workerConnection);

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
                $review = app(ReviewProvider::class)->execute((string) $profile->id, $admin->id, 'approved', self::REASON);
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
            $profile->forceDelete();
            $account->forceDelete();
            $admin->forceDelete();
        }
        $this->assertFalse($events->exists());
    }

    private function raceWorker(string $operation, int $adminId, int $accountId, int $providerId): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
            $db = $app->make('db')->connection();
            $server = $db->selectOne('SELECT VERSION() AS version, @@port AS port, DATABASE() AS database_name, CONNECTION_ID() AS connection_id');
            if (!$app->environment('testing') || $db->getConfig('host') !== '127.0.0.1' || (int) $server->port !== 3307
                || $server->version !== '8.0.46' || $server->database_name !== 'marketplace_app_test') {
                exit(2);
            }
            Illuminate\Support\Facades\Log::shouldReceive('channel')->with('single')->andReturn(new Psr\Log\NullLogger);
            echo 'CONNECTION='.$server->connection_id.PHP_EOL;
            [, $operation, $adminId, $accountId, $providerId] = $argv;
            try {
                $result = $operation === 'approve'
                    ? $app->make(App\Actions\Admin\ReviewProvider::class)->execute($providerId, (int) $adminId, 'approved', 'Concurrent review')
                        ->approval_status
                    : $app->make(App\Actions\Admin\UpdateUserStatus::class)->execute($accountId, (int) $adminId, 'suspended', 'Concurrent suspension')
                        ->status;
            } catch (Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $error) {
                $result = $error->getStatusCode();
            }
            echo 'RESULT='.$result.PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', $operation, (string) $adminId, (string) $accountId, (string) $providerId], base_path(), timeout: 15);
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
