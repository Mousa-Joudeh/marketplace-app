<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Auth\Events\Verified;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

final class CustomerIdentityTest extends TestCase
{
    use DatabaseTransactions;

    public function test_registration_explicitly_assigns_customer_role(): void
    {
        $email = fake()->unique()->safeEmail();
        $this->postJson('/register', [
            'name' => 'Synthetic customer', 'email' => $email, 'role' => 'admin',
            'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
        ])->assertCreated();

        $customer = User::where('email', $email)->firstOrFail();
        $this->assertSame('customer', $customer->role);
        $this->assertNull($customer->email_verified_at);
        $this->getJson('/api/customer/me')->assertOk()->assertJsonPath('data.role', 'customer')
            ->assertJsonMissingPath('data.remember_token')->assertJsonMissingPath('data.password');
    }

    public function test_verification_requires_the_link_owner_and_email_change_cannot_reuse_verification(): void
    {
        Event::fake([Verified::class]);
        Notification::fake();
        $customer = User::factory()->unverified()->create(['status' => 'active']);
        $other = User::factory()->unverified()->create(['status' => 'active']);
        $this->actingAs($customer, 'web')->postJson('/api/customer/email/verification-notification')->assertAccepted();

        $url = null;
        Notification::assertSentTo($customer, VerifyEmail::class, function (VerifyEmail $message) use ($customer, &$url): bool {
            $url = $message->toMail($customer)->actionUrl;

            return true;
        });

        $this->actingAs($other, 'web')->getJson($url)->assertForbidden();
        $this->actingAs($customer, 'web')->getJson($url.'&extra=1')->assertForbidden();
        $this->head($url)->assertStatus(405);
        $this->getJson($url)->assertNoContent();
        $this->getJson($url)->assertNoContent();
        Event::assertDispatchedTimes(Verified::class, 1);
        $this->assertTrue($customer->fresh()->hasVerifiedEmail());
        $this->putJson('/user/profile-information', [
            'name' => 'Synthetic customer', 'email' => fake()->unique()->safeEmail(),
        ])->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertSame($customer->email, $customer->fresh()->email);
    }

    public function test_current_user_has_the_existing_flat_identity_contract(): void
    {
        $customer = User::factory()->create(['role' => 'customer', 'status' => 'active'])->fresh();
        $this->actingAs($customer, 'web')->getJson('/api/user')
            ->assertOk()->assertExactJson($customer->attributesToArray());
    }

    public function test_verification_resend_reports_mail_failure_without_account_details(): void
    {
        Log::spy();
        Mail::shouldReceive('mailer')->once()->andThrow(new \RuntimeException('Synthetic private transport detail.'));
        $customer = User::factory()->unverified()->create(['status' => 'active']);

        $this->actingAs($customer, 'web')->postJson('/api/customer/email/verification-notification')
            ->assertServiceUnavailable()->assertExactJson(['message' => 'Verification email is temporarily unavailable.']);
        Log::shouldHaveReceived('warning')->once()->with('Customer verification email could not be sent.', [
            'exception_type' => \RuntimeException::class,
        ]);
    }

    public function test_database_session_payload_is_encrypted_and_can_be_read_back(): void
    {
        config(['session.driver' => 'database']);
        $manager = app('session');
        $manager->forgetDrivers();
        $session = $manager->driver();
        $session->start();
        $session->put('verification_probe', 'Synthetic session marker');
        $session->save();

        $stored = DB::table('sessions')->where('id', $session->getId())->value('payload');
        $this->assertIsString($stored);
        $this->assertStringNotContainsString('Synthetic session marker', base64_decode($stored, true));

        $manager->forgetDrivers();
        $next = $manager->driver();
        $next->setId($session->getId());
        $next->start();
        $this->assertSame('Synthetic session marker', $next->get('verification_probe'));
    }

    public function test_html_verification_resumes_after_login_without_forwarding_the_signed_url(): void
    {
        config(['provider.password_reset.destinations.customer' => 'https://app.example.test/auth/reset-password']);
        $customer = User::factory()->unverified()->create(['status' => 'active']);
        $link = URL::temporarySignedRoute('customer.verification.verify', now()->addMinutes(10), [
            'id' => $customer->id, 'hash' => sha1($customer->email),
        ], absolute: false);
        $resume = '/api/customer/email/verification-resume';

        $this->getJson($link)->assertUnauthorized();
        $this->get($link.'&next=https://untrusted.example.test')->assertForbidden()
            ->assertSessionMissing('customer_verification_resume');
        $this->head($link)->assertStatus(405)->assertSessionMissing('customer_verification_resume');
        $this->get($link)->assertRedirect('https://app.example.test/auth/login?resume=email-verification')
            ->assertHeader('Referrer-Policy', 'no-referrer');
        $this->assertFalse($customer->fresh()->hasVerifiedEmail());

        $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
        $this->postJson('/login', ['email' => $customer->email, 'password' => 'password'])->assertOk();
        $this->withCookie(config('session.cookie'), session()->getId());
        $this->get($resume.'?return_to=https://untrusted.example.test')->assertRedirect($link)
            ->assertSessionMissing('customer_verification_resume');
        $this->get($link)->assertNoContent();
        $this->assertTrue($customer->fresh()->hasVerifiedEmail());
        $this->getJson($resume)->assertNotFound();
    }

    public function test_verification_resume_fails_closed_for_untrusted_configuration_or_wrong_account(): void
    {
        $customer = User::factory()->unverified()->create(['status' => 'active']);
        $other = User::factory()->unverified()->create(['status' => 'active']);
        $link = URL::temporarySignedRoute('customer.verification.verify', now()->addMinutes(10), [
            'id' => $customer->id, 'hash' => sha1($customer->email),
        ], absolute: false);
        config(['provider.password_reset.destinations.customer' => 'https://app.example.test/auth/reset-password?next=unsafe']);
        $this->get($link)->assertStatus(503)->assertSessionMissing('customer_verification_resume');
        config(['provider.password_reset.destinations.customer' => 'https://app.example.test/auth/reset-password']);
        $this->get($link)->assertRedirect();
        $this->withCookie(config('session.cookie'), session()->getId());
        $this->actingAs($other, 'web')->getJson('/api/customer/email/verification-resume')->assertForbidden();
        $this->assertFalse($customer->fresh()->hasVerifiedEmail());
    }

    public function test_legacy_full_name_edits_clear_stale_customer_split_names_without_changing_email(): void
    {
        $account = User::factory()->create(['status' => 'active']);
        $account->forceFill(['name' => 'Original Customer', 'first_name' => 'Original', 'last_name' => 'Customer'])->saveOrFail();
        $this->actingAs($account, 'web')->putJson('/user/profile-information', [
            'name' => 'Original Customer', 'email' => $account->email,
        ])->assertOk();
        $this->assertSame('Original', $account->fresh()->first_name);
        $this->putJson('/user/profile-information', ['name' => 'New display name', 'email' => $account->email])->assertOk();
        $updated = $account->fresh();
        $this->assertSame('New display name', $updated->name);
        $this->assertNull($updated->first_name);
        $this->assertNull($updated->last_name);
        $this->assertSame($account->email, $updated->email);
    }

    public function test_sessions_are_owned_and_revocation_requires_recent_password(): void
    {
        config(['sanctum.stateful' => ['localhost']]);
        $this->withHeader('Origin', 'http://localhost');
        $customer = User::factory()->create(['status' => 'active']);
        $other = User::factory()->create(['status' => 'active']);
        $own = bin2hex(random_bytes(20));
        $foreign = bin2hex(random_bytes(20));
        DB::table('sessions')->insert([
            ['id' => $own, 'user_id' => $customer->id, 'last_activity' => now()->timestamp, 'payload' => ''],
            ['id' => $foreign, 'user_id' => $other->id, 'last_activity' => now()->timestamp, 'payload' => ''],
        ]);

        $ownReference = $this->actingAs($customer, 'web')->getJson('/api/customer/sessions')
            ->assertOk()->assertJsonCount(1, 'data')->json('data.0.reference');
        $this->deleteJson('/api/customer/sessions/'.$ownReference)->assertStatus(423);
        Auth::forgetGuards();
        $foreignReference = $this->actingAs($other, 'web')->getJson('/api/customer/sessions')->assertOk()->json('data.0.reference');
        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->withSession(['auth.password_confirmed_at' => now()->timestamp]);
        $this->deleteJson('/api/customer/sessions/'.$foreignReference)->assertNotFound();
        $this->assertSame($customer->getRememberToken(), $customer->fresh()->getRememberToken());
        $this->deleteJson('/api/customer/sessions/'.$ownReference)->assertNoContent();
        $this->assertNotSame($customer->getRememberToken(), $customer->fresh()->getRememberToken());
        $this->assertDatabaseHas('sessions', ['id' => $foreign]);
        $this->assertDatabaseMissing('sessions', ['id' => $own]);
    }

    public function test_customer_routes_reject_guests_other_roles_and_suspended_customers(): void
    {
        $this->getJson('/api/customer/me')->assertUnauthorized();
        foreach (['admin', 'provider', 'customer'] as $role) {
            $account = User::factory()->create(['role' => $role, 'status' => $role === 'customer' ? 'suspended' : 'active']);
            $this->actingAs($account, 'web')->getJson('/api/customer/me')->assertForbidden();
        }
    }
}
