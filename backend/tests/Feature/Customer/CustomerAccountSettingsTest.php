<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

final class CustomerAccountSettingsTest extends TestCase
{
    use DatabaseTransactions;

    public function test_updates_settings_without_implicitly_changing_email(): void
    {
        $customer = User::factory()->create(['status' => 'active']);
        $this->actingAs($customer, 'web')->patchJson('/api/customer/me', [
            'first_name' => 'Fixture', 'last_name' => 'Customer', 'locale' => 'ar',
            'privacy_preferences' => ['marketing' => false],
        ])->assertOk()->assertJsonPath('data.name', 'Fixture Customer')->assertJsonPath('data.locale', 'ar');
        $this->patchJson('/api/customer/me', ['email' => 'unexpected@example.test'])->assertUnprocessable();
        $this->assertSame($customer->email, $customer->fresh()->email);
    }

    public function test_email_change_requires_step_up_and_uses_a_single_use_digest(): void
    {
        config(['sanctum.stateful' => ['localhost']]);
        $customer = User::factory()->create(['status' => 'active']);
        $address = fake()->unique()->safeEmail();
        $this->actingAs($customer, 'web')->withHeader('Origin', 'http://localhost');
        $this->postJson('/api/customer/account/email/change', ['email' => $address])->assertStatus(423);
        $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
        $transport = Mail::mailer()->getSymfonyTransport();
        $this->postJson('/api/customer/account/email/change', ['email' => $address])->assertAccepted();
        $message = $transport->messages()->last()->getOriginalMessage();
        preg_match('/[a-f0-9]{64}/', $message->getTextBody(), $tokens);
        $token = $tokens[0];
        $this->assertSame(hash('sha256', $token), $customer->fresh()->pending_email_token_digest);
        $this->postJson('/api/customer/account/email/confirm', ['token' => str_repeat('0', 64)])->assertUnprocessable();
        $this->postJson('/api/customer/account/email/confirm', ['token' => $token])->assertNoContent();
        $customer->refresh();
        $this->assertSame($address, $customer->email);
        $this->assertTrue($customer->hasVerifiedEmail());
        $this->assertNull($customer->pending_email_token_digest);
    }
}
