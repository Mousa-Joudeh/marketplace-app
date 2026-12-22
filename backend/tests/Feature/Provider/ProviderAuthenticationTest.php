<?php

namespace Tests\Feature\Provider;

use App\Actions\Admin\UpdateUserStatus;
use App\Jobs\DeliverProviderVerification;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Auth\Events\Verified;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Queue\Events\JobQueued;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Fortify\Fortify;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Psr\Log\NullLogger;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class ProviderAuthenticationTest extends TestCase
{
    use DatabaseTransactions;

    private string $queueName;

    protected function setUp(): void
    {
        parent::setUp();

        $this->queueName = 'provider-auth-test-'.Str::uuid();
        config(['queue.connections.database.queue' => $this->queueName]);
    }

    public static function providerTypes(): array
    {
        return [['individual'], ['business']];
    }

    #[DataProvider('providerTypes')]
    public function test_registration_creates_an_unverified_draft_and_encrypted_verification_job(string $type): void
    {
        Notification::fake();
        $input = $this->registration($type);

        $this->register($input)->assertCreated()->assertExactJson(['data' => [
            'approval_status' => 'draft',
            'email_verified' => false,
            'next_action' => 'sign_in',
        ]]);
        $this->assertGuest('web');

        $user = User::where('email', strtolower($input['email']))->sole();
        $profile = $user->providerProfile()->sole();
        $this->assertSame('provider', $user->role);
        $this->assertSame('active', $user->status);
        $this->assertFalse($user->hasVerifiedEmail());
        $this->assertTrue(Hash::check($input['password'], $user->password));
        $this->assertSame($type, $profile->provider_type);
        $this->assertSame('draft', $profile->approval_status);
        $this->assertSame(0, $profile->application_revision);
        $this->assertNull($profile->reviewed_at);
        $this->assertNull($profile->submitted_at);
        $this->assertFalse(ProviderProfile::operational()->whereKey($profile->id)->exists());
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'user.registered',
            'subject_id' => $user->id,
            'actor_id' => $user->id,
        ]);

        $payload = DB::table('jobs')->where('queue', $this->queueName)->sole()->payload;
        $this->assertStringNotContainsString($user->email, $payload);
        $this->assertStringNotContainsString($input['password'], $payload);
        $this->assertStringNotContainsString('O:', json_decode($payload, true, flags: JSON_THROW_ON_ERROR)['data']['command']);
        Notification::assertNothingSent();
        Queue::connection('database')->pop($this->queueName)->fire();
        Notification::assertSentToTimes($user, VerifyEmail::class, 1);

        $this->register($input)->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->postJson('/login', ['email' => $user->email, 'password' => $input['password']])
            ->assertOk()->assertExactJson(['two_factor' => false]);
        $this->getJson('/api/user')->assertOk()->assertJsonPath('role', 'provider');
        $this->getJson('/api/admin/me')->assertForbidden();
    }

    public function test_registration_rejects_injected_fields_and_invalid_input(): void
    {
        $input = $this->registration();

        $this->register($input + ['role' => 'admin', 'approval_status' => 'approved', 'reviewed_at' => null])
            ->assertUnprocessable()->assertJsonValidationErrors('request');
        $this->register(array_replace($input, ['provider_type' => 'other', 'email' => 'invalid']))
            ->assertUnprocessable()->assertJsonValidationErrors(['provider_type', 'email']);
        $this->register(array_replace($input, ['password' => str_repeat('é', 37), 'password_confirmation' => str_repeat('é', 37)]))
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->assertDatabaseMissing('users', ['email' => strtolower($input['email'])]);
        $this->assertDatabaseMissing('jobs', ['queue' => $this->queueName]);
    }

    public function test_enqueue_failure_rolls_back_the_user_profile_activity_and_job(): void
    {
        config(['logging.default' => 'null']);
        $input = $this->registration();
        $userId = null;
        Event::listen('eloquent.created: '.User::class, function (User $user) use (&$userId): void {
            $userId = $user->id;
        });
        Event::listen(JobQueued::class, function (JobQueued $event): void {
            if ($event->job instanceof DeliverProviderVerification) {
                throw new RuntimeException('Synthetic failure after enqueue.');
            }
        });

        $this->register($input)->assertServerError();

        $this->assertNotNull($userId);
        $this->assertDatabaseMissing('users', ['id' => $userId]);
        $this->assertDatabaseMissing('provider_profiles', ['user_id' => $userId]);
        $this->assertDatabaseMissing('marketplace_activity_events', ['event_type' => 'user.registered', 'subject_id' => $userId]);
        $this->assertDatabaseMissing('jobs', ['queue' => $this->queueName]);
    }

    public function test_only_the_eligible_account_can_verify_a_valid_link_once(): void
    {
        Event::fake([Verified::class]);
        $user = $this->provider();
        $other = $this->provider();
        $url = $this->verificationUrl($user);

        $this->getJson($url)->assertUnauthorized();
        $this->actingAs($other)->getJson($url)->assertForbidden();
        $this->actingAs($user)->getJson($url.'&tampered=1')->assertForbidden();
        $this->getJson($this->verificationUrl($user, -1))->assertForbidden();
        $this->json('HEAD', $url)->assertStatus(405);
        $this->assertFalse($user->fresh()->hasVerifiedEmail());

        $this->getJson($url)->assertNoContent()->assertHeader('Referrer-Policy', 'no-referrer');
        $verifiedAt = $user->fresh()->email_verified_at;
        $this->assertNotNull($verifiedAt);
        $this->travel(1)->minutes();
        $this->getJson($url)->assertNoContent();
        $this->assertEquals($verifiedAt, $user->fresh()->email_verified_at);
        Event::assertDispatchedTimes(Verified::class, 1);
    }

    public function test_shared_profile_endpoint_allows_name_changes_and_refuses_provider_email_changes(): void
    {
        $user = $this->provider(['email_verified_at' => now()]);
        $oldLink = $this->verificationUrl($user);

        $this->actingAs($user)->putJson('/user/profile-information', [
            'name' => $user->name,
            'email' => Str::uuid().'@example.test',
        ])->assertUnprocessable()->assertJsonValidationErrors('email');

        $this->putJson('/user/profile-information', ['name' => 'Updated name', 'email' => $user->email])->assertOk();
        $this->assertSame('Updated name', $user->fresh()->name);
        $this->assertSame($user->email, $user->fresh()->email);
        $this->assertTrue($user->fresh()->hasVerifiedEmail());
        $this->getJson($oldLink)->assertNoContent();
    }

    public function test_session_listing_and_revocation_require_ownership_and_recent_password_confirmation(): void
    {
        config(['sanctum.stateful' => ['localhost']]);
        $this->withHeader('Origin', 'http://localhost')->getJson('/api/provider/sessions')->assertUnauthorized();
        $owner = $this->provider();
        $other = $this->provider();
        $rememberToken = Str::random(60);
        $owner->setRememberToken($rememberToken);
        $owner->saveOrFail();
        $guard = Auth::guard('web');
        $recallerName = $guard->getRecallerName();
        $recaller = implode('|', [$owner->id, $rememberToken, $guard->hashPasswordForCookie($owner->getAuthPassword())]);
        $this->actingAs($owner, 'web')->withSession([]);
        $current = app('session.store')->getId();
        $this->withCredentials()->withCookie(config('session.cookie'), $current);
        $remote = Str::random(40);
        $foreign = Str::random(40);
        $expired = Str::random(40);
        foreach ([[$current, $owner, 0], [$remote, $owner, 1], [$foreign, $other, 1], [$expired, $owner, 200]] as [$id, $account, $minutes]) {
            DB::table('sessions')->insert([
                'id' => $id, 'user_id' => $account->id, 'payload' => 'never serialized',
                'last_activity' => now()->subMinutes($minutes)->timestamp,
            ]);
        }

        $list = $this->getJson('/api/provider/sessions')->assertOk()->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.is_current', true)->assertJsonPath('data.1.is_current', false);
        $this->assertStringNotContainsString($remote, $list->getContent());
        $this->assertStringNotContainsString('never serialized', $list->getContent());
        $remoteRef = $list->json('data.1.reference');
        $currentRef = $list->json('data.0.reference');

        $this->getJson('/api/provider/sessions?per_page=51')->assertUnprocessable();
        $this->deleteJson('/api/provider/sessions/'.$remoteRef)->assertStatus(423);
        $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
        $this->deleteJson('/api/provider/sessions/'.$currentRef)->assertConflict();
        Auth::forgetGuards();
        $this->actingAs($other, 'web')->deleteJson('/api/provider/sessions/'.$remoteRef)->assertNotFound();
        $this->assertDatabaseHas('sessions', ['id' => $remote]);
        $this->assertSame($rememberToken, $owner->fresh()->getRememberToken());
        Auth::forgetGuards();
        $this->actingAs($owner, 'web')->deleteJson('/api/provider/sessions/'.$remoteRef)->assertNoContent();
        $this->deleteJson('/api/provider/sessions/'.$remoteRef)->assertNotFound();
        $this->assertDatabaseMissing('sessions', ['id' => $remote]);
        $this->assertDatabaseHas('sessions', ['id' => $foreign]);
        $this->assertNotSame($rememberToken, $owner->fresh()->getRememberToken());
        $this->getJson('/api/user')->assertOk()->assertJsonPath('id', $owner->id);

        app('session.store')->flush();
        Auth::forgetGuards();
        $this->withCookie(config('session.cookie'), Str::random(40))
            ->withCookie($recallerName, $recaller)->getJson('/api/user')->assertUnauthorized();
    }

    public function test_suspension_revokes_sessions_and_a_pending_mfa_challenge_even_after_reactivation(): void
    {
        $provider = $this->mfaAccount('provider');
        $admin = $this->provider(['role' => 'admin']);
        $remember = Str::random(60);
        $provider->forceFill(['remember_token' => $remember])->save();
        $id = Str::random(40);
        DB::table('sessions')->insert(['id' => $id, 'user_id' => $provider->id, 'payload' => '', 'last_activity' => now()->timestamp]);

        $this->postJson('/login', ['email' => $provider->email, 'password' => 'Synthetic-mfa-password!', 'remember' => true])
            ->assertOk()->assertExactJson(['two_factor' => true]);
        Log::shouldReceive('channel')->with('single')->andReturn(new NullLogger);
        app(UpdateUserStatus::class)->execute((string) $provider->id, $admin->id, 'suspended', 'Synthetic suspension.');
        $this->assertDatabaseMissing('sessions', ['id' => $id]);
        $this->assertNotSame($remember, $provider->fresh()->getRememberToken());
        app(UpdateUserStatus::class)->execute((string) $provider->id, $admin->id, 'active', 'Synthetic reactivation.');
        $this->postJson('/two-factor-challenge', ['recovery_code' => 'synthetic-recovery'])
            ->assertUnprocessable()->assertJsonValidationErrors('code');
        $this->assertGuest('web');

        $this->postJson('/login', ['email' => $provider->email, 'password' => 'Synthetic-mfa-password!', 'remember' => true])
            ->assertOk()->assertExactJson(['two_factor' => true]);
        $this->postJson('/two-factor-challenge', ['recovery_code' => 'synthetic-recovery'])->assertNoContent();
    }

    public function test_admin_mfa_and_remember_me_login_keep_their_existing_contracts(): void
    {
        $admin = $this->mfaAccount('admin');
        $this->postJson('/login', ['email' => $admin->email, 'password' => 'Synthetic-mfa-password!', 'remember' => true])
            ->assertOk()->assertExactJson(['two_factor' => true]);
        $this->postJson('/two-factor-challenge', ['recovery_code' => 'synthetic-recovery'])
            ->assertNoContent()->assertCookie(Auth::guard('web')->getRecallerName());
        $this->getJson('/api/admin/me')->assertOk();
        $this->assertNotContains('synthetic-recovery', $admin->fresh()->recoveryCodes());
    }

    private function mfaAccount(string $role): User
    {
        return $this->provider([
            'role' => $role,
            'password' => Hash::make('Synthetic-mfa-password!'),
            'two_factor_secret' => Fortify::currentEncrypter()->encrypt('synthetic-totp'),
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt(json_encode(['synthetic-recovery'])),
        ]);
    }

    public function test_resend_enforces_access_and_throttles_per_account(): void
    {
        $this->postJson('/email/verification-notification')->assertUnauthorized();
        $this->actingAs($this->provider(['status' => 'suspended']))
            ->postJson('/email/verification-notification')->assertForbidden();
        $this->actingAs($this->provider(['role' => 'customer']))
            ->postJson('/email/verification-notification')->assertForbidden();

        $this->actingAs($this->provider());
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $this->postJson('/email/verification-notification')->assertAccepted();
        }
        $this->postJson('/email/verification-notification')->assertTooManyRequests();
        $this->assertSame(3, DB::table('jobs')->where('queue', $this->queueName)->count());
        $this->actingAs($this->provider(['email_verified_at' => now()]))
            ->postJson('/email/verification-notification')->assertAccepted();
        $this->assertSame(3, DB::table('jobs')->where('queue', $this->queueName)->count());
    }

    public function test_verification_job_refuses_logging_mail_and_skips_obsolete_addresses(): void
    {
        Notification::fake();
        config(['mail.default' => 'log']);
        $user = $this->provider();
        $job = new DeliverProviderVerification($user->id, hash('sha256', $user->email));

        try {
            $job->handle();
            $this->fail('A verification link must not be sent through the log mail transport.');
        } catch (RuntimeException $error) {
            $this->assertSame('Provider verification email could not be delivered.', $error->getMessage());
            $this->assertNull($error->getPrevious());
        }

        $user->forceFill(['email' => Str::uuid().'@example.test'])->save();
        $job->handle();
        Notification::assertNothingSent();
    }

    public function test_only_already_approved_legacy_profiles_bypass_email_verification(): void
    {
        $cases = [
            [null, null, 'approved', null, 'active', true],
            [null, now(), 'approved', null, 'active', false],
            ['individual', null, 'approved', null, 'active', false],
            ['individual', now(), 'approved', now(), 'active', true],
            [null, null, 'pending', null, 'active', false],
            [null, null, 'approved', null, 'suspended', false],
        ];

        foreach ($cases as [$type, $reviewedAt, $approval, $verifiedAt, $status, $eligible]) {
            $profile = $this->provider(['email_verified_at' => $verifiedAt, 'status' => $status])
                ->providerProfile()->forceCreate([
                    'display_name' => 'Synthetic Provider',
                    'city' => 'Amman',
                    'slug' => (string) Str::ulid(),
                    'provider_type' => $type,
                    'approval_status' => $approval,
                    'reviewed_at' => $reviewedAt,
                    'legal_name' => 'Synthetic legal name',
                    'verification_documents' => ['identity' => ['key' => 'synthetic-private-key']],
                ]);

            $this->assertSame($eligible, ProviderProfile::operational()->whereKey($profile->id)->exists());
            $this->assertArrayNotHasKey('verification_documents', $profile->toArray());
            $this->assertArrayNotHasKey('legal_name', $profile->toArray());
        }
    }

    public function test_registration_is_throttled_without_changing_shared_routes(): void
    {
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->register([])->assertUnprocessable();
        }
        $this->register($this->registration())->assertTooManyRequests();
        $this->assertSame('/register', route('register.store', absolute: false));
        $this->assertSame('/forgot-password', route('password.email', absolute: false));
        $this->assertSame('/reset-password', route('password.update', absolute: false));
        $this->assertFalse(Route::has('password.reset'));
    }

    public function test_competing_registrations_commit_only_one_account(): void
    {
        $input = $this->registration();
        $email = strtolower($input['email']);
        $queue = $this->queueName;
        $workers = [];
        $connections = [];
        $inputs = [];
        $db = DB::build(DB::connection()->getConfig());

        try {
            foreach (range(1, 2) as $index) {
                $stdin = new InputStream;
                $worker = $this->registrationWorker($email, $queue)->setInput($stdin);
                $workers[] = $worker;
                $worker->start();
                $this->assertTrue($worker->waitUntil(fn ($type, $output) => str_contains($output, 'READY=')));
                preg_match('/READY=(\d+)/', $worker->getOutput(), $match);
                $connections[] = $match[1];
                $inputs[$index] = $stdin;
            }

            $this->assertNotSame(...$connections);
            foreach ($inputs as $stdin) {
                $stdin->write("continue\n");
                $stdin->close();
            }

            $statuses = [];
            foreach ($workers as $worker) {
                $this->assertSame(0, $worker->wait());
                preg_match('/STATUS=(\d+)/', $worker->getOutput(), $match);
                $statuses[] = (int) $match[1];
            }
            sort($statuses);
            $this->assertSame([201, 422], $statuses);
            $userId = $db->table('users')->where('email', $email)->sole()->id;
            $this->assertSame(1, $db->table('provider_profiles')->where('user_id', $userId)->count());
            $this->assertSame(1, $db->table('marketplace_activity_events')->where('event_type', 'user.registered')->where('subject_id', $userId)->count());
            $this->assertSame(1, $db->table('jobs')->where('queue', $queue)->count());
        } finally {
            foreach ($workers as $worker) {
                if ($worker->isRunning()) {
                    $worker->stop(1);
                }
            }
            $db->transaction(function () use ($db, $email, $queue): void {
                $id = $db->table('users')->where('email', $email)->value('id');
                if ($id !== null) {
                    $db->table('marketplace_activity_events')->where('event_type', 'user.registered')->where('subject_id', $id)->delete();
                    $db->table('provider_profiles')->where('user_id', $id)->delete();
                    $db->table('users')->where('id', $id)->delete();
                }
                $db->table('jobs')->where('queue', $queue)->delete();
            });
            $db->disconnect();
        }
    }

    private function registrationWorker(string $email, string $queue): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
            $kernel->bootstrap();
            $db = $app->make('db')->connection();
            $server = Tests\TestDatabaseGuard::verify($app, $db);
            [, $email, $queue] = $argv;
            config(['queue.connections.database.queue' => $queue]);
            App\Models\User::creating(static function () use ($server): void {
                echo "READY={$server->id}\n";
                flush();
                if (trim((string) fgets(STDIN)) !== 'continue') {
                    exit(3);
                }
            });
            $request = Illuminate\Http\Request::create('/api/provider/register', 'POST', [
                'email' => $email, 'name' => 'Synthetic Provider', 'display_name' => 'Synthetic Studio',
                'city' => 'Amman', 'provider_type' => 'individual',
                'password' => 'Synthetic-provider-test!', 'password_confirmation' => 'Synthetic-provider-test!',
            ], server: ['HTTP_ACCEPT' => 'application/json']);
            $response = $kernel->handle($request);
            echo 'STATUS='.$response->getStatusCode().PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', $email, $queue], base_path(), timeout: 15);
    }

    private function provider(array $attributes = []): User
    {
        return User::factory()->create($attributes + [
            'role' => 'provider',
            'status' => 'active',
            'email_verified_at' => null,
        ]);
    }

    private function registration(string $type = 'individual'): array
    {
        return [
            'name' => 'Synthetic Provider',
            'email' => 'Synthetic-'.Str::uuid().'@example.test',
            'password' => 'Synthetic-provider-test!',
            'password_confirmation' => 'Synthetic-provider-test!',
            'display_name' => 'Synthetic Studio',
            'city' => 'Amman',
            'provider_type' => $type,
        ];
    }

    private function register(array $input): TestResponse
    {
        return $this->postJson('/api/provider/register', $input);
    }

    private function verificationUrl(User $user, int $minutes = 60): string
    {
        return URL::temporarySignedRoute('verification.verify', now()->addMinutes($minutes), [
            'id' => $user->id,
            'hash' => sha1($user->email),
        ], absolute: false);
    }
}
