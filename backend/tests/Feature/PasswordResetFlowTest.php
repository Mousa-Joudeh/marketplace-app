<?php

namespace Tests\Feature;

use App\Jobs\DeliverPasswordReset;
use App\Jobs\IssuePasswordReset;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset as PasswordResetEvent;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Queue\Events\JobQueued;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class PasswordResetFlowTest extends TestCase
{
    use DatabaseTransactions;

    private const OLD_PASSWORD = 'Synthetic-old-password!';
    private const NEW_PASSWORD = 'Synthetic-new-password!';
    private const LINK_MESSAGE = 'If the email is registered, you will receive a password reset link.';

    private string $queueName;

    protected function setUp(): void
    {
        parent::setUp();
        $this->queueName = 'recovery-test-'.Str::uuid();
        config(['queue.connections.database.queue' => $this->queueName, 'logging.default' => 'null']);
    }

    public function test_link_request_returns_the_same_response_for_sent_unknown_and_throttled_accounts(): void
    {
        Notification::fake();
        $admin = $this->admin();

        foreach ([strtoupper($admin->email), 'missing@example.test', $admin->email] as $email) {
            $this->postJson('/forgot-password', ['email' => $email])
                ->assertOk()
                ->assertExactJson(['message' => self::LINK_MESSAGE]);
        }

        $this->assertSame(3, DB::table('jobs')->where('queue', $this->queueName)->count());
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);
        Notification::assertNothingSent();
        $this->workJobs(4);
        Notification::assertSentToTimes($admin, ResetPassword::class, 1);
        Notification::assertCount(1);
    }

    public function test_request_limits_do_not_depend_on_account_existence(): void
    {
        $admin = $this->admin();
        foreach ([$admin->email, 'unknown@example.test'] as $email) {
            foreach (range(1, 3) as $attempt) {
                $this->postJson('/forgot-password', ['email' => $attempt % 2 ? strtoupper($email) : $email])
                    ->assertOk()->assertExactJson(['message' => self::LINK_MESSAGE]);
            }
            $this->postJson('/forgot-password', ['email' => $email])->assertTooManyRequests();
        }
        foreach (range(1, 2) as $attempt) {
            $this->postJson('/forgot-password', ['email' => "another-{$attempt}@example.test"])->assertOk();
        }
        $this->postJson('/forgot-password', ['email' => 'network-limit@example.test'])->assertTooManyRequests();
        $this->assertSame(8, DB::table('jobs')->where('queue', $this->queueName)->count());
    }

    public function test_intake_outage_is_generic_even_when_queueing_fails_after_insert(): void
    {
        $admin = $this->admin();
        Event::listen(JobQueued::class, function (JobQueued $event): void {
            if ($event->job instanceof IssuePasswordReset) {
                throw new RuntimeException('Synthetic protected transport detail.');
            }
        });
        foreach ([$admin->email, 'unknown@example.test'] as $email) {
            $this->postJson('/forgot-password', ['email' => $email])
                ->assertServiceUnavailable()->assertExactJson(['message' => 'Password recovery is temporarily unavailable.']);
        }
        $this->assertDatabaseMissing('jobs', ['queue' => $this->queueName]);
    }

    public function test_link_request_rejects_malformed_email(): void
    {
        Notification::fake();

        $this->postJson('/forgot-password', ['email' => 'invalid'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');

        Notification::assertNothingSent();
    }

    public function test_valid_token_updates_the_password_once_and_requires_a_new_login(): void
    {
        $admin = $this->admin();
        $admin->forceFill(['remember_token' => Str::random(60)])->save();
        $oldRemember = $admin->getRememberToken();
        $session = $this->sessionFor($admin);
        $payload = $this->resetPayload($admin, $this->requestResetToken($admin));

        $this->postJson('/reset-password', $payload)->assertOk();
        $this->assertGuest('web');
        $this->getJson('/api/admin/me')->assertUnauthorized();
        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $admin->fresh()->password));
        $this->assertNotSame($oldRemember, $admin->fresh()->getRememberToken());
        $this->assertDatabaseMissing('sessions', ['id' => $session]);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);

        $this->postJson('/reset-password', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');

        $this->postJson('/login', ['email' => $admin->email, 'password' => self::OLD_PASSWORD])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');
        $this->assertGuest('web');

        $this->postJson('/login', ['email' => $admin->email, 'password' => self::NEW_PASSWORD])
            ->assertOk()
            ->assertExactJson(['two_factor' => false]);
        $this->getJson('/api/admin/me')->assertOk()->assertJsonPath('id', $admin->id);
    }

    public function test_reset_rolls_back_password_token_and_sessions_together(): void
    {
        $admin = $this->admin();
        $session = $this->sessionFor($admin);
        $token = $this->requestResetToken($admin);
        Event::listen(PasswordResetEvent::class, fn () => throw new RuntimeException('Synthetic reset failure.'));

        $this->postJson('/reset-password', $this->resetPayload($admin, $token))->assertServerError();
        $this->assertTrue(Hash::check(self::OLD_PASSWORD, $admin->fresh()->password));
        $this->assertSame($admin->getRememberToken(), $admin->fresh()->getRememberToken());
        $this->assertDatabaseHas('sessions', ['id' => $session, 'user_id' => $admin->id]);
        $this->assertTrue(Password::broker()->tokenExists($admin, $token));
    }

    public function test_credential_updates_invalidate_existing_reset_tokens(): void
    {
        $admin = $this->admin();
        $this->requestResetToken($admin);
        $this->actingAs($admin)->putJson('/user/password', [
            'current_password' => self::OLD_PASSWORD,
            'password' => self::NEW_PASSWORD,
            'password_confirmation' => self::NEW_PASSWORD,
        ])->assertOk();
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);

        Password::broker()->createToken($admin);
        $this->putJson('/user/profile-information', ['email' => Str::uuid().'@example.test', 'name' => $admin->name])->assertOk();
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);
    }

    public function test_mail_uses_the_trusted_role_destination_and_refuses_log_transport(): void
    {
        $paths = ['admin' => '/admin/reset-password', 'provider' => '/provider/reset-password', 'customer' => '/auth/reset-password'];
        foreach ($paths as $role => $path) {
            $user = User::factory()->create(['role' => $role, 'status' => 'active']);
            $token = Password::broker()->createToken($user);
            $url = 'https://frontend.example.test'.$path;
            config(['provider.password_reset.destinations.'.$role => $url]);

            $message = (new ResetPassword($token))->toMail($user);
            $this->assertSame($url, strtok($message->actionUrl, '#'));
            parse_str(parse_url($message->actionUrl, PHP_URL_FRAGMENT), $fragment);
            $this->assertSame(['email' => $user->email, 'token' => $token], $fragment);
        }

        config(['mail.default' => 'log']);
        $admin = $this->admin();
        $token = Password::broker()->createToken($admin);
        $job = new DeliverPasswordReset($admin->id, hash('sha256', $admin->email), $token);
        try {
            $job->handle();
            $this->fail('The log transport should be blocked.');
        } catch (RuntimeException $error) {
            $this->assertSame('Password reset email could not be delivered.', $error->getMessage());
            $this->assertNull($error->getPrevious());
            $this->assertSame(3, $job->tries);
            $this->assertSame([30, 120], $job->backoff);
        }
        Password::broker()->deleteToken($admin);
        $job->handle();
    }

    public function test_invalid_expired_and_mismatched_email_tokens_leave_passwords_unchanged(): void
    {
        $admin = $this->admin();
        $otherAdmin = $this->admin();
        $token = $this->requestResetToken($admin);

        $this->postJson('/reset-password', $this->resetPayload($admin, 'invalid-fixture-token'))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');
        $this->postJson('/reset-password', $this->resetPayload($otherAdmin, $token))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');

        $expiryMinutes = (int) config('auth.passwords.users.expire');
        $this->travel($expiryMinutes + 1)->minutes();
        $this->postJson('/reset-password', $this->resetPayload($admin, $token))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');
        $this->travelBack();

        $this->assertTrue(Hash::check(self::OLD_PASSWORD, $admin->fresh()->password));
        $this->assertTrue(Hash::check(self::OLD_PASSWORD, $otherAdmin->fresh()->password));
        $this->assertGuest('web');
    }

    public function test_existing_api_only_reset_routes_are_preserved(): void
    {
        $this->assertSame('/forgot-password', route('password.email', absolute: false));
        $this->assertSame('/reset-password', route('password.update', absolute: false));
        $this->assertFalse(Route::has('password.reset'));
        $this->assertNotNull(ResetPassword::$createUrlCallback);
    }

    public function test_parallel_http_redemption_consumes_the_token_once(): void
    {
        $db = DB::build(DB::connection()->getConfig());
        $admin = User::factory()->make([
            'role' => 'admin', 'status' => 'active', 'password' => Hash::make(self::OLD_PASSWORD),
        ])->setConnection($db->getName());
        $admin->saveOrFail();
        $token = Str::random(64);
        $workers = [];
        $ids = [];

        try {
            $db->table('password_reset_tokens')->insert([
                'email' => $admin->email, 'token' => Hash::make($token), 'created_at' => now(),
            ]);
            $db->beginTransaction();
            $db->table('users')->where('id', $admin->id)->lockForUpdate()->first();

            foreach (range(1, 2) as $index) {
                $worker = $this->redemptionWorker($this->resetPayload($admin, $token));
                $workers[] = $worker;
                $worker->start();
                $this->assertTrue($worker->waitUntil(fn ($type, $data) => str_contains($data, 'READY=')));
                preg_match('/READY=(\d+)/', $worker->getOutput(), $match);
                $ids[] = (int) $match[1];
            }
            $this->assertNotSame($ids[0], $ids[1]);

            $deadline = microtime(true) + 5;
            do {
                $waiting = array_filter($db->select('SHOW FULL PROCESSLIST'), fn (object $row): bool =>
                    in_array((int) $row->Id, $ids, true) && str_contains(strtolower($row->Info ?? ''), 'for update'));
                if (count($waiting) === 2) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
            $this->assertCount(2, $waiting, 'Both workers must reach the account lock before release.');
            $db->commit();

            $results = [];
            foreach ($workers as $worker) {
                $this->assertSame(0, $worker->wait());
                preg_match('/RESULT=(\d+)/', $worker->getOutput(), $match);
                $results[] = (int) $match[1];
            }
            sort($results);
            $this->assertSame([200, 422], $results);
            $this->assertFalse($db->table('password_reset_tokens')->where('email', $admin->email)->exists());
            $this->assertTrue(Hash::check(self::NEW_PASSWORD, $admin->fresh()->password));
        } finally {
            if ($db->transactionLevel() !== 0) {
                $db->rollBack();
            }
            foreach ($workers as $worker) {
                if ($worker->isRunning()) {
                    $worker->stop(1);
                }
            }
            $db->table('password_reset_tokens')->where('email', $admin->email)->delete();
            $admin->forceDelete();
            $db->disconnect();
        }
    }

    private function redemptionWorker(array $payload): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
            $kernel->bootstrap();
            $db = $app->make('db')->connection();
            $server = $db->selectOne('SELECT CONNECTION_ID() id, VERSION() version, DATABASE() schema_name, @@port port, @@server_uuid uuid, CURRENT_USER() account, CURRENT_ROLE() active_role');
            if (!$app->environment('testing') || $db->getDriverName() !== 'mysql' || $db->getConfig('host') !== '127.0.0.1'
                || (int) $server->port !== 33319 || $server->schema_name !== 'marketplace_app_provider_test'
                || $server->version !== '8.0.46' || $server->uuid !== getenv('CONCURRENCY_TEST_DB_SERVER_UUID')
                || !str_starts_with($server->account, $db->getConfig('username').'@') || $server->active_role !== 'NONE') {
                exit(2);
            }
            config(['logging.default' => 'null', 'session.driver' => 'array']);
            $request = Illuminate\Http\Request::create('/reset-password', 'POST', json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR),
                server: ['HTTP_ACCEPT' => 'application/json']);
            echo 'READY='.$server->id.PHP_EOL;
            flush();
            $response = $kernel->handle($request);
            echo 'RESULT='.$response->getStatusCode().PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code], base_path(), input: json_encode($payload, JSON_THROW_ON_ERROR), timeout: 15);
    }

    private function admin(): User
    {
        return User::factory()->create([
            'role' => 'admin',
            'status' => 'active',
            'password' => Hash::make(self::OLD_PASSWORD),
        ]);
    }

    private function requestResetToken(User $admin): string
    {
        Notification::fake();

        $this->postJson('/forgot-password', ['email' => $admin->email])
            ->assertOk()
            ->assertExactJson(['message' => self::LINK_MESSAGE]);

        $this->workJobs(2);

        return Notification::sent($admin, ResetPassword::class)->sole()->token;
    }

    private function workJobs(int $count): void
    {
        for ($index = 0; $index < $count; $index++) {
            $job = Queue::connection('database')->pop($this->queueName);
            $this->assertNotNull($job);
            $job->fire();
        }
        $this->assertDatabaseMissing('jobs', ['queue' => $this->queueName]);
    }

    private function sessionFor(User $user): string
    {
        $id = Str::random(40);
        DB::table('sessions')->insert(['id' => $id, 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);

        return $id;
    }

    private function resetPayload(User $user, string $token): array
    {
        return [
            'email' => $user->email,
            'token' => $token,
            'password' => self::NEW_PASSWORD,
            'password_confirmation' => self::NEW_PASSWORD,
        ];
    }
}
