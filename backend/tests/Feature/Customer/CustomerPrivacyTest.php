<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class CustomerPrivacyTest extends TestCase
{
    use DatabaseTransactions;

    public function test_admin_can_approve_export_and_messages_do_not_expose_private_state(): void
    {
        config(['sanctum.stateful' => ['localhost']]);
        $customer = User::factory()->create(['status' => 'active']);
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($customer, 'web')->withHeader('Origin', 'http://localhost')
            ->withSession(['auth.password_confirmed_at' => now()->timestamp]);
        $id = $this->postJson('/api/customer/privacy/export')->assertAccepted()->json('data.id');
        $this->postJson('/api/customer/privacy/export')->assertAccepted()->assertJsonPath('data.id', $id);
        $this->getJson('/api/customer/privacy/export')->assertNotFound();

        Auth::forgetGuards();
        $this->actingAs($admin, 'web')->patchJson('/api/admin/customer-privacy/'.$customer->id.'/export', [
            'decision' => 'approved', 'request_id' => $id,
        ])->assertOk();
        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->getJson('/api/customer/privacy/export')->assertOk()
            ->assertJsonPath('data.email', $customer->email)->assertJsonMissingPath('data.password');
    }
}
