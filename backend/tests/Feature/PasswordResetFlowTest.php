<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class PasswordResetFlowTest extends TestCase
{
    use DatabaseTransactions;

    private const OLD_PASSWORD = 'Synthetic-old-password!';
    private const NEW_PASSWORD = 'Synthetic-new-password!';
    private const LINK_MESSAGE = 'If the email is registered, you will receive a password reset link.';

    public function test_link_request_returns_the_same_response_for_sent_unknown_and_throttled_accounts(): void
    {
        Notification::fake();
        $admin = $this->admin();

        foreach ([strtoupper($admin->email), 'missing@example.test', $admin->email] as $email) {
            $this->postJson('/forgot-password', ['email' => $email])
                ->assertOk()
                ->assertExactJson(['message' => self::LINK_MESSAGE]);
        }

        Notification::assertSentToTimes($admin, ResetPassword::class, 1);
        Notification::assertCount(1);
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
        $payload = $this->resetPayload($admin, $this->requestResetToken($admin));

        $this->postJson('/reset-password', $payload)->assertOk();
        $this->assertGuest('web');
        $this->getJson('/api/admin/me')->assertUnauthorized();
        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $admin->fresh()->password));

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
        $this->assertNull(ResetPassword::$createUrlCallback);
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

        return Notification::sent($admin, ResetPassword::class)->sole()->token;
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
