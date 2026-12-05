<?php

namespace Tests\Feature\Provider;

use App\Models\MarketplaceActivityEvent;
use App\Models\User;
use App\Services\Provider\ProviderAi;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class ProviderAiTest extends TestCase
{
    use DatabaseTransactions;

    public function test_tools_fail_closed_without_a_unique_owned_entitlement_and_check_resource_ownership(): void
    {
        config(['services.openai.key' => 'test-key']);
        Http::preventStrayRequests();
        [$owner] = ProviderCatalogTest::provider();
        [$foreignOwner, $foreign] = ProviderCatalogTest::provider();
        $booking = ProviderReviewTest::booking($foreign);
        $this->entitle($foreignOwner);

        $this->actingAs($owner, 'web')->getJson('/api/provider/ai/tools')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/provider/ai/provider-profile')->assertForbidden();
        $this->entitle($owner);
        $this->getJson('/api/provider/ai/tools')->assertOk()->assertJsonCount(11, 'data');
        $this->postJson('/api/provider/ai/customer-communication', ['booking_id' => $booking->id, 'text' => 'A draft'])->assertNotFound();
        $this->postJson('/api/provider/ai/not-a-tool')->assertNotFound();
        $this->postJson('/api/provider/ai/demand-forecast')->assertOk()->assertJsonPath('data.state', 'insufficient_evidence');
        Http::assertNothingSent();
        $this->entitle($owner);
        $this->postJson('/api/provider/ai/provider-profile')->assertForbidden();
    }

    public function test_ai_keeps_booking_value_out_of_the_prompt_and_reserves_attempts(): void
    {
        config(['services.openai.key' => 'test-key']);
        Http::preventStrayRequests();
        Http::fake(['api.openai.com/*' => Http::response([
            'status' => 'completed',
            'output' => [['type' => 'message', 'content' => [
                ['type' => 'output_text', 'text' => '{"advice":["Compare booking activity across periods."]}'],
            ]]],
        ])]);
        [$owner, $profile] = ProviderCatalogTest::provider();
        $this->entitle($owner, 1);
        $booking = ProviderReviewTest::booking($profile, ['confirmed_at' => now()->subDay(), 'total_amount' => '123.456']);
        $this->actingAs($owner, 'web')->postJson('/api/provider/ai/business-data-question', [
            'text' => 'How are bookings changing? Example contact example@example.test',
        ])->assertOk()->assertJsonPath('data.state', 'completed')->assertJsonPath('data.evidence.booking_value.value', '123.456')
            ->assertJsonPath('data.evidence.settlement_status', 'unavailable');
        Http::assertSent(function (Request $request) use ($booking): bool {
            return $request['store'] === false && ! str_contains($request['input'], '123.456')
                && ! str_contains($request['input'], 'example@example.test') && ! str_contains($request['input'], $booking->reference);
        });
        $this->postJson('/api/provider/ai/business-performance')->assertTooManyRequests();
        Http::assertSentCount(1);
        $this->assertSame(1, MarketplaceActivityEvent::query()->where('actor_id', $owner->id)
            ->where('event_type', 'provider.ai.attempt_reserved')->count());
        $this->assertDatabaseMissing('ai_sessions', ['user_id' => $owner->id]);
    }

    public function test_ai_rejects_unsupported_financial_claims_and_sanitizes_upstream_failures(): void
    {
        config(['services.openai.key' => 'test-key']);
        Http::preventStrayRequests();
        Http::fake(['api.openai.com/*' => Http::sequence()->push([
            'status' => 'completed',
            'output' => [['type' => 'message', 'content' => [
                ['type' => 'output_text', 'text' => '{"advice":["Collected revenue was high."]}'],
            ]]],
        ])->push(['error' => 'Upstream secret'], 429)]);
        [$owner] = ProviderCatalogTest::provider();
        $this->entitle($owner, 2);
        $this->actingAs($owner, 'web')->postJson('/api/provider/ai/business-performance')->assertStatus(502)
            ->assertJsonPath('message', 'Provider AI returned invalid advice.');
        $this->postJson('/api/provider/ai/business-performance')->assertStatus(502)
            ->assertJsonPath('message', 'Provider AI did not return a usable response.');
    }

    private function entitle(User $owner, int $usageLimit = 4): void
    {
        $owner->aiSubscriptions()->forceCreate([
            'plan_code' => ProviderAi::TRIAL_PLAN, 'status' => 'active',
            'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(), 'usage_limit' => $usageLimit,
            'price_amount' => '0.000', 'currency' => 'JOD',
        ]);
    }
}
