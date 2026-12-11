<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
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
        $this->assertTrue($customer->fresh()->hasVerifiedEmail());
        $this->putJson('/user/profile-information', [
            'name' => 'Synthetic customer', 'email' => fake()->unique()->safeEmail(),
        ])->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertSame($customer->email, $customer->fresh()->email);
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
        $this->deleteJson('/api/customer/sessions/'.$ownReference)->assertNoContent();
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
