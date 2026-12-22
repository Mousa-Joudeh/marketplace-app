<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class CurrentAdminTest extends TestCase
{
    use DatabaseTransactions;

    private const PASSWORD = 'Synthetic-admin-release-password!';

    private const RECOVERY = 'fixture-recovery-code';

    public function test_guests_cannot_access_the_admin_endpoint(): void
    {
        $this->getJson('/api/admin/me')->assertUnauthorized();
    }

    public function test_customers_cannot_access_the_admin_endpoint(): void
    {
        $customer = (new User)->forceFill(['role' => 'customer', 'status' => 'active']);

        $this->actingAs($customer)->getJson('/api/admin/me')->assertForbidden();
    }

    public function test_suspended_admins_cannot_access_the_admin_endpoint(): void
    {
        $admin = (new User)->forceFill(['role' => 'admin', 'status' => 'suspended']);

        $this->actingAs($admin)->getJson('/api/admin/me')->assertForbidden();
    }

    public function test_suspended_admin_cannot_use_fortify_but_can_log_out(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin, 'web');
        $admin->forceFill(['status' => 'suspended'])->saveOrFail();

        $this->postJson('/user/confirm-password', ['password' => self::PASSWORD])->assertForbidden();
        $this->postJson('/logout')->assertNoContent();
        $this->assertGuest('web');
    }

    public function test_active_admins_can_read_their_profile(): void
    {
        $admin = (new User)->forceFill([
            'id' => 1,
            'name' => 'Test Admin',
            'role' => 'admin',
            'status' => 'active',
        ]);

        $this->actingAs($admin)->getJson('/api/admin/me')
            ->assertOk()
            ->assertExactJson([
                'id' => 1, 'name' => 'Test Admin', 'email' => null, 'role' => 'admin',
                'avatar_path' => null, 'two_factor_status' => 'disabled',
            ]);
    }

    public function test_mfa_enrollment_and_totp_gate_admin_access_until_challenge_succeeds(): void
    {
        $admin = $this->admin();
        $this->postJson('/login', $this->credentials($admin))->assertOk()->assertExactJson(['two_factor' => false]);
        $this->getJson('/api/admin/me')->assertOk();
        $this->postJson('/user/confirm-password', ['password' => self::PASSWORD])->assertCreated();
        $this->postJson('/user/two-factor-authentication')->assertOk();
        $admin->refresh();
        $this->assertNull($admin->two_factor_confirmed_at);
        $this->getJson('/api/admin/me')->assertOk()->assertJsonPath('two_factor_status', 'pending_confirmation');
        $enrollmentCode = $this->otp($admin);
        $this->postJson('/user/confirmed-two-factor-authentication', ['code' => $enrollmentCode])->assertOk();
        $this->assertNotNull($admin->fresh()->two_factor_confirmed_at);
        $this->getJson('/api/admin/me')->assertOk()->assertJsonPath('two_factor_status', 'enabled');
        $this->signOut();

        $this->postJson('/login', $this->credentials($admin))->assertOk()->assertExactJson(['two_factor' => true]);
        $this->assertGuest('web');
        $this->getJson('/api/admin/me')->assertUnauthorized();
        $this->getJson('/api/user')->assertUnauthorized();
        $this->postJson('/two-factor-challenge', ['code' => 'not-a-valid-code'])
            ->assertUnprocessable()->assertJsonValidationErrors('code');
        $this->postJson('/two-factor-challenge', ['code' => $enrollmentCode])
            ->assertUnprocessable()->assertJsonValidationErrors('code');
        $this->getJson('/api/admin/dashboard')->assertUnauthorized();
        $this->postJson('/two-factor-challenge', ['code' => $this->otp($admin, 1)])->assertNoContent();
        $this->assertAuthenticatedAs($admin, 'web');
        $this->getJson('/api/admin/me')->assertOk()->assertJsonPath('id', $admin->id);

        foreach (['/api/user', '/api/admin/me', '/api/admin/users/'.$admin->id, '/api/admin/users/'.$admin->id.'?view=preview'] as $path) {
            $response = $this->getJson($path)->assertOk();
            foreach (['two_factor_secret', 'two_factor_recovery_codes', 'remember_token', 'password'] as $field) {
                $response->assertJsonMissingPath($field)->assertJsonMissingPath('data.'.$field);
            }
            $response->assertDontSee($admin->two_factor_secret)->assertDontSee($admin->two_factor_recovery_codes);
        }
    }

    public function test_recovery_code_is_single_use_and_invalid_challenges_are_rate_limited(): void
    {
        $authenticator = new Google2FA;
        $admin = $this->admin([
            'two_factor_secret' => Fortify::currentEncrypter()->encrypt($authenticator->generateSecretKey()),
            'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt(json_encode([self::RECOVERY], JSON_THROW_ON_ERROR)),
            'two_factor_confirmed_at' => now(),
        ]);
        $this->postJson('/login', $this->credentials($admin))->assertOk()->assertJsonPath('two_factor', true);
        $this->postJson('/two-factor-challenge', ['recovery_code' => self::RECOVERY])->assertNoContent();
        $this->getJson('/api/admin/me')->assertOk();
        $this->assertNotContains(self::RECOVERY, $admin->fresh()->recoveryCodes());
        $this->signOut();

        $this->postJson('/login', $this->credentials($admin))->assertOk()->assertJsonPath('two_factor', true);
        for ($attempt = 0; $attempt < 4; $attempt++) {
            $this->postJson('/two-factor-challenge', ['recovery_code' => self::RECOVERY])
                ->assertUnprocessable()->assertJsonValidationErrors('recovery_code');
        }
        $this->postJson('/two-factor-challenge', ['code' => $this->otp($admin)])->assertTooManyRequests();
        $this->getJson('/api/admin/me')->assertUnauthorized();
        $this->travel(61)->seconds();
        $this->postJson('/two-factor-challenge', ['code' => $this->otp($admin)])->assertNoContent();
        $this->getJson('/api/admin/me')->assertOk();
    }

    public function test_passkey_endpoints_are_unregistered(): void
    {
        foreach (['login-options', 'login', 'confirm-options', 'confirm', 'registration-options', 'store', 'destroy'] as $route) {
            $this->assertFalse(Route::has('passkey.'.$route));
        }
        $this->getJson('/passkeys/login/options')->assertNotFound();
        $this->postJson('/passkeys/login')->assertNotFound();
        $this->actingAs($this->admin())->postJson('/user/passkeys')->assertNotFound();
    }

    private function admin(array $attributes = []): User
    {
        return User::factory()->create($attributes + ['role' => 'admin', 'status' => 'active', 'password' => self::PASSWORD]);
    }

    private function credentials(User $user): array
    {
        return ['email' => $user->email, 'password' => self::PASSWORD];
    }

    private function signOut(): void
    {
        $this->postJson('/logout')->assertNoContent();
        // The feature client reuses the Laravel container across requests.
        Auth::forgetGuards();
        Auth::shouldUse('web');
    }

    private function otp(User $user, int $nextSlot = 0): string
    {
        $engine = new Google2FA;

        return $engine->oathTotp(Fortify::currentEncrypter()->decrypt($user->two_factor_secret), $engine->getTimestamp() + $nextSlot);
    }
}
