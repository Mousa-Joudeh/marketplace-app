<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class CustomerTrialAiTest extends TestCase
{
    use DatabaseTransactions;

    public function test_history_and_feedback_are_owned_and_trial_status_consumes_no_quota_or_network(): void
    {
        Http::fake();
        $customer = User::factory()->create(['status' => 'active']);
        $other = User::factory()->create(['status' => 'active']);
        $period = $customer->aiSubscriptions()->forceCreate([
            'plan_code' => 'customer_trial', 'status' => 'active', 'starts_at' => now()->subHour(),
            'ends_at' => now()->addDay(), 'usage_limit' => 3, 'price_amount' => '0.000', 'currency' => 'JOD',
            'provisioning_key' => 'fixture-customer-trial',
        ]);
        $session = $customer->aiSessions()->forceCreate([
            'tool_key' => 'customer_project_planner', 'status' => 'completed', 'inputs' => ['internal' => 'fixture'],
            'output' => ['text' => 'Synthetic response', 'internal' => 'fixture'], 'ai_subscription_id' => $period->id,
        ]);
        $customer->aiSessions()->forceCreate(['tool_key' => 'provider-profile', 'status' => 'completed', 'inputs' => []]);

        $this->actingAs($customer, 'web')->getJson('/api/customer/ai/trial')->assertOk()
            ->assertJsonPath('data.invocation_available', false)->assertJsonPath('data.trial.remaining', 2);
        $this->getJson('/api/customer/ai/sessions')->assertOk()->assertJsonCount(1, 'data');
        $url = '/api/customer/ai/sessions/'.$session->id;
        $this->getJson($url)->assertOk()->assertJsonPath('data.result_text', 'Synthetic response')->assertJsonMissingPath('data.inputs');
        $payload = ['rating' => 4, 'text' => 'Fixture feedback'];
        $first = $this->patchJson($url.'/feedback', $payload)->assertOk()->assertJsonPath('data.feedback.rating', 4)->json('data.feedback.at');
        $this->patchJson($url.'/feedback', $payload)->assertOk()->assertJsonPath('data.feedback.at', $first);
        $this->postJson('/api/customer/ai/invoke', [])->assertNotFound();
        $this->assertSame(2, $customer->aiSessions()->count());

        Auth::forgetGuards();
        $this->actingAs($other, 'web')->getJson($url)->assertNotFound();
        $this->patchJson($url.'/feedback', $payload)->assertNotFound();
        Http::assertNothingSent();
    }
}
