<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class AdminGlobalSearchTest extends TestCase
{
    use DatabaseTransactions;

    private const ENDPOINT = '/api/admin/search';

    public function test_search_requires_active_admin_and_has_bounded_query_only_inputs(): void
    {
        $this->search(['q' => 'Studio'])->assertUnauthorized();
        foreach ([['customer', 'active'], ['admin', 'suspended']] as [$role, $status]) {
            $this->actingAs((new User)->forceFill(compact('role', 'status')));
            $this->search(['q' => 'Studio'])->assertForbidden();
        }
        $this->signIn();
        foreach ([
            [[], 'q'],
            [['q' => 'a'], 'q'],
            [['q' => '0'], 'q'],
            [['q' => str_repeat('a', 101)], 'q'],
            [['types' => ['users', 'users']], 'types.0'],
            [['types' => ['unknown']], 'types.0'],
            [['types' => [1 => 'users']], 'types'],
            [['limit' => 6], 'limit'],
            [['limit' => 0], 'limit'],
            [['email' => 'secret@example.test'], 'query'],
        ] as [$filters, $field]) {
            $this->search($filters === [] ? [] : $filters + ['q' => 'Studio'])
                ->assertUnprocessable()->assertJsonValidationErrors($field);
        }
        $this->getJson(self::ENDPOINT.'?q=Studio&'.str_repeat('&', 2048))
            ->assertUnprocessable()->assertJsonValidationErrors('query');
        $this->json('GET', self::ENDPOINT.'?q=a', ['q' => 'Studio'])
            ->assertUnprocessable()->assertJsonValidationErrors('q');
    }

    public function test_user_relevance_is_stable_and_matches_wildcards_literally_without_exposing_email(): void
    {
        $this->signIn();
        $contains = User::factory()->create(['name' => 'The Studio %_! team']);
        $prefix = User::factory()->create(['name' => 'Studio %_! North']);
        $nextPrefix = User::factory()->create(['name' => 'Studio %_! South']);
        $exact = User::factory()->create(['name' => 'Studio %_!', 'email' => 'unlisted@example.test']);
        User::factory()->create(['name' => 'Studio XYZ team']);
        User::factory()->create(['name' => 'Studio %_!'])->delete();

        $filters = ['q' => 'Studio %_!', 'types' => ['users']];
        $result = $this->search($filters + ['limit' => 3])->assertOk()
            ->assertJsonPath('groups.users.has_more', true)->assertJsonCount(3, 'groups.users.items')
            ->assertJsonPath('groups.users.items.0.destination.path', '/users/'.$exact->id)
            ->assertJsonPath('groups.users.items.0.id', (string) $exact->id);
        $this->assertSame(['id', 'label', 'status', 'destination'], array_keys($result->json('groups.users.items.0')));
        $this->assertSame(array_map('strval', [$exact->id, $prefix->id, $nextPrefix->id]), array_column($result->json('groups.users.items'), 'id'));
        $all = $this->search($filters)->assertOk()->assertJsonPath('groups.users.has_more', false);
        $this->assertSame(array_map('strval', [$exact->id, $prefix->id, $nextPrefix->id, $contains->id]), array_column($all->json('groups.users.items'), 'id'));
        $this->search(['q' => 'unlisted@example.test', 'types' => ['users']])->assertOk()->assertJsonCount(0, 'groups.users.items');
        $this->getJson('/api/admin/users?search=unlisted')->assertOk()->assertJsonPath('data.0.id', $exact->id);
        $this->search(['q' => (string) $exact->id, 'types' => ['users']])->assertOk()
            ->assertJsonPath('groups.users.items.0.id', (string) $exact->id);
        $this->search(['q' => '18446744073709551616', 'types' => ['users']])->assertOk()->assertJsonCount(0, 'groups.users.items');
        $this->search(['q' => '18446744073709551615', 'types' => ['users']])->assertOk()->assertJsonCount(0, 'groups.users.items');
    }

    public function test_payments_are_opt_in_and_exact_local_identity_only(): void
    {
        $this->signIn();
        $customer = User::factory()->create();
        $provider = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider'])->id,
            'display_name' => 'Reference provider', 'slug' => 'reference-provider', 'city' => 'Amman', 'approval_status' => 'pending',
        ]);
        $provider->save();
        $booking = (new Booking)->forceFill([
            'customer_id' => $customer->id, 'provider_profile_id' => $provider->id, 'reference' => 'booking-%_!-001',
            'status' => 'pending', 'total_amount' => '25.000', 'subtotal_amount' => '25.000', 'currency' => 'JOD', 'agreed_scope' => 'Test booking',
        ]);
        $booking->save();
        $payment = (new Payment)->forceFill([
            'booking_id' => $booking->id, 'method' => 'stripe', 'status' => 'pending', 'amount' => '25.000',
            'reference' => 'payment-%_!-001', 'currency' => 'JOD', 'transaction_type' => 'charge',
            'idempotency_key' => 'private-idempotency-token', 'external_transaction_id' => 'private-external-id',
        ]);
        $payment->save();

        $this->search(['q' => $payment->reference])->assertOk()->assertJsonMissingPath('groups.payments');
        foreach ([$payment->reference, (string) $payment->id] as $term) {
            $this->search(['q' => $term, 'types' => ['payments']])->assertOk()
                ->assertJsonPath('groups.payments.items.0.label', $payment->reference)
                ->assertJsonPath('groups.payments.items.0.destination.path', '/payments/'.$payment->id)
                ->assertJsonMissingPath('groups.payments.items.0.amount')
                ->assertDontSee('private-external-id')->assertDontSee('private-idempotency-token');
        }
        foreach (['payment-', 'private-external-id', $booking->reference] as $term) {
            $this->search(['q' => $term, 'types' => ['payments']])->assertOk()->assertJsonCount(0, 'groups.payments.items');
        }
        $this->search(['q' => '%_!', 'types' => ['bookings']])->assertOk()
            ->assertJsonPath('groups.bookings.items.0.destination.path', '/bookings/'.$booking->id);
        $this->search(['q' => $provider->slug, 'types' => ['providers']])->assertOk()
            ->assertJsonPath('groups.providers.items.0.destination.path', '/providers/'.$provider->id);
        $provider->delete();
        $this->search(['q' => $provider->slug, 'types' => ['providers']])->assertOk()->assertJsonCount(0, 'groups.providers.items');
    }

    public function test_query_count_depends_on_selected_groups_and_page_commands_need_no_sql(): void
    {
        $this->signIn();
        DB::enableQueryLog();
        try {
            $result = $this->search(['q' => 'work queue', 'types' => ['pages']])->assertOk();
            $result->assertJsonPath('groups.pages.items.0.destination.path', '/work-queue')
                ->assertJsonPath('groups.pages.items.0.id', 'work_queue');
            $this->assertSame([], DB::getQueryLog());

            foreach ([[null, 7], [['users', 'payments', 'pages'], 2]] as [$types, $expected]) {
                DB::flushQueryLog();
                $this->search(array_filter(['q' => 'Studio', 'types' => $types]))->assertOk();
                $queries = DB::getQueryLog();
                $this->assertCount($expected, $queries);
                foreach ($queries as $entry) {
                    $this->assertStringNotContainsString('count(', strtolower($entry['query']));
                    $this->assertStringContainsString('limit 5', strtolower($entry['query']));
                }
            }
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    }

    private function signIn(): void
    {
        $this->actingAs((new User)->forceFill(['id' => 1, 'role' => 'admin', 'status' => 'active']));
    }

    private function search(array $filters): TestResponse
    {
        return $this->getJson(self::ENDPOINT.'?'.http_build_query($filters));
    }
}
