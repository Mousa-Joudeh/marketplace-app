<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\BookingPerformanceQuery;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class AdminSmartWorkQueueTest extends TestCase
{
    use DatabaseTransactions;

    private const ENDPOINT = '/api/admin/work-queue';

    private const AS_OF = '2026-12-02T07:00:00Z';

    public function test_requires_an_active_admin_and_bounds_smart_parameters(): void
    {
        $this->travelTo(CarbonImmutable::parse(self::AS_OF));
        $this->smart()->assertUnauthorized();
        foreach ([['customer', 'active'], ['provider', 'active'], ['admin', 'suspended']] as [$role, $status]) {
            $this->actingAs(User::factory()->create(compact('role', 'status')));
            $this->smart()->assertForbidden();
        }

        $this->signIn();
        foreach ([
            'type' => ['pending_bookings', ['pending_providers']],
            'search' => [str_repeat('a', 101), ['studio']],
            'sort' => ['starts_at desc', ''],
            'page' => [0, 10001, '1.5', [1]],
            'per_page' => [0, 51, [15]],
            'as_of' => ['2026-12-02T07:00:01Z', '2026-12-02T02:00:00-05:00', '2026-11-31T07:00:00Z', ['2026-12-02']],
        ] as $field => $values) {
            foreach ($values as $value) {
                $this->smart([$field => $value])->assertUnprocessable()->assertJsonValidationErrors($field);
            }
        }
        $this->smart(['priority' => 'high'])->assertUnprocessable()->assertJsonValidationErrors('query');
        $this->getJson(self::ENDPOINT.'?view[]=smart')->assertUnprocessable()->assertJsonValidationErrors('view');
        $this->getJson(self::ENDPOINT.'?view=unknown')->assertUnprocessable()->assertJsonValidationErrors('view');
        $this->getJson(self::ENDPOINT.'?type=past_start_pending_bookings')->assertUnprocessable()->assertJsonValidationErrors('type');
        $this->json('GET', self::ENDPOINT.'?view=smart&page=10001', ['page' => 1])
            ->assertUnprocessable()->assertJsonValidationErrors('page');
        $this->postJson(self::ENDPOINT.'?view=smart')->assertMethodNotAllowed();
    }

    public function test_shared_kpis_match_queue_counts_and_exact_booking_populations(): void
    {
        $this->signIn();
        $this->travelTo(CarbonImmutable::parse('2026-12-02T07:00:00.500000Z'));
        $provider = $this->provider('Pending suspended account', accountStatus: 'suspended');
        $deleted = $this->provider('Soft-deleted pending');
        $deleted->delete();
        $approved = $this->provider('Approved provider', approvalStatus: 'approved');
        $customer = User::factory()->create();
        $pastOld = $this->booking($approved, $customer, 'Past-Old', '2026-11-29 12:00:00');
        $pastFirst = $this->booking($approved, $customer, 'Past-Tie-A', '2026-12-02 06:59:59');
        $pastSecond = $this->booking($approved, $customer, 'Past-Tie-B', '2026-12-02 06:59:59');
        $upcomingFirst = $this->booking($approved, $customer, 'Boundary-Start', '2026-12-02 07:00:00');
        $upcomingLast = $this->booking($approved, $customer, 'Boundary-End', '2026-12-03 07:00:00');
        $this->booking($approved, $customer, 'Outside', '2026-12-03 07:00:01');
        $this->booking($approved, $customer, 'No-Time', null);
        $this->booking($approved, $customer, 'Confirmed', '2026-12-02 07:00:01', 'confirmed');

        $kpis = $this->getJson('/api/admin/analytics/batch?'.http_build_query([
            'kpi_ids' => ['pending_providers', 'upcoming_pending_bookings', 'past_start_pending_bookings'],
        ]))->assertOk()->assertJsonPath('as_of', self::AS_OF)->json('kpis');
        $counts = array_column($kpis, 'value');
        $this->assertSame([1, 2, 3], $counts);
        $this->getJson('/api/admin/dashboard')->assertOk()->assertJsonPath('metrics.pending_providers', 1);

        $providerResponse = $this->smart()->assertOk()
            ->assertJsonPath('as_of', self::AS_OF)
            ->assertJsonPath('counts.by_type', [
                'pending_providers' => 1, 'upcoming_pending_bookings' => 2, 'past_start_pending_bookings' => 3,
            ])
            ->assertJsonPath('counts.by_priority', ['high' => 3, 'medium' => 2, 'normal' => 1])
            ->assertJsonPath('items.total', 1)
            ->assertJsonPath('items.data.0.id', $provider->id)
            ->assertJsonPath('items.data.0.priority', 'normal')
            ->assertJsonPath('items.data.0.reason_code', 'provider_approval_pending')
            ->assertJsonPath('items.data.0.recommended_action', 'review_provider')
            ->assertJsonPath('items.data.0.record_url', '/providers/'.$provider->id)
            ->assertJsonMissingPath('items.data.0.approval_eligible');
        $this->getJson('/api/admin'.$providerResponse->json('items.data.0.record_url'))->assertOk();

        foreach ([
            ['upcoming_pending_bookings', 'medium', 'booking_starts_within_24h_while_pending', [$upcomingFirst, $upcomingLast]],
            ['past_start_pending_bookings', 'high', 'booking_start_passed_while_pending', [$pastOld, $pastFirst, $pastSecond]],
        ] as [$type, $priority, $reason, $expected]) {
            $kpi = $kpis[$type];
            $queue = $this->smart(['type' => $type, 'as_of' => self::AS_OF])->assertOk()
                ->assertJsonPath('as_of', self::AS_OF)
                ->assertJsonPath('counts.by_type.'.$type, $kpi['value'])
                ->assertJsonPath('items.total', $kpi['value'])
                ->assertJsonPath('items.data.0.priority', $priority)
                ->assertJsonPath('items.data.0.reason_code', $reason)
                ->assertJsonPath('items.data.0.recommended_action', 'review_booking')
                ->assertJsonPath('items.data.0.record_url', '/bookings/'.$expected[0]->id);
            $ids = array_map(fn (Booking $booking): int => $booking->id, $expected);
            $this->assertSame($ids, array_column($queue->json('items.data'), 'id'));
            $records = $this->getJson('/api/admin/bookings?'.http_build_query($kpi['drill_down']['filters']))
                ->assertOk()->assertJsonPath('total', $kpi['value']);
            $this->assertEqualsCanonicalizing($ids, array_column($records->json('data'), 'id'));
            $this->getJson('/api/admin'.$queue->json('items.data.0.record_url'))->assertOk();
        }
    }

    public function test_literal_search_does_not_change_global_counts_and_provider_null_dates_sort_last(): void
    {
        $this->signIn();
        $first = $this->provider('Studio %_!', createdAt: '2026-11-01 00:00:00');
        $second = $this->provider('Different studio', city: 'City %_!', createdAt: '2026-11-01 00:00:00');
        $null = $this->provider('Studio %_!', createdAt: null);
        $this->provider('Studio ABC!', city: 'Other City');
        $this->provider('Approved %_!', approvalStatus: 'approved');

        $selection = ['search' => '%_!', 'per_page' => 2];
        $page = $this->smart($selection)->assertOk()
            ->assertJsonPath('counts.by_type.pending_providers', 4)
            ->assertJsonPath('counts.by_priority.normal', 4)
            ->assertJsonPath('items.total', 3)
            ->assertJsonPath('items.per_page', 2);
        $this->assertSame([$first->id, $second->id], array_column($page->json('items.data'), 'id'));
        $next = $this->getJson($page->json('items.next_page_url'))->assertOk()
            ->assertJsonPath('items.current_page', 2)->assertJsonPath('items.data.0.id', $null->id);
        $this->assertSame($page->json('as_of'), $next->json('as_of'));

        $newest = $this->smart(['search' => '%_!', 'sort' => 'newest'])->assertOk();
        $this->assertSame([$second->id, $first->id, $null->id], array_column($newest->json('items.data'), 'id'));
        $this->smart(['search' => "' OR 1=1 --"])->assertOk()->assertJsonPath('items.total', 0);
    }

    public function test_pagination_pins_server_resolved_as_of_while_status_remains_live(): void
    {
        $this->signIn();
        $this->travelTo(CarbonImmutable::parse(self::AS_OF));
        $provider = $this->provider('Approved', approvalStatus: 'approved');
        $customer = User::factory()->create();
        $first = $this->booking($provider, $customer, 'A%_!-1', '2026-12-02 07:01:00');
        $second = $this->booking($provider, $customer, 'A%_!-2', '2026-12-02 07:02:00');
        $last = $this->booking($provider, $customer, 'A%_!-3', '2026-12-03 07:00:00');
        $outside = $this->booking($provider, $customer, 'A%_!-4', '2026-12-03 07:05:00');
        $this->booking($provider, $customer, 'Axxx!-5', '2026-12-02 07:01:30');

        $selection = ['type' => 'upcoming_pending_bookings', 'search' => '%_!', 'sort' => 'oldest', 'per_page' => 1];
        $page = $this->smart($selection)->assertOk()
            ->assertJsonPath('as_of', self::AS_OF)
            ->assertJsonPath('items.data.0.id', $first->id)
            ->assertJsonPath('items.total', 3)->assertJsonPath('counts.by_type.upcoming_pending_bookings', 4);
        parse_str(parse_url($page->json('items.next_page_url'), PHP_URL_QUERY), $params);
        $this->assertEquals($selection + ['view' => 'smart', 'as_of' => self::AS_OF, 'page' => 2], $params);

        $this->travelTo(CarbonImmutable::parse('2026-12-02T07:06:00Z'));
        $next = $this->getJson($page->json('items.next_page_url'))->assertOk()
            ->assertJsonPath('as_of', self::AS_OF)
            ->assertJsonPath('items.total', 3)->assertJsonPath('items.data.0.id', $second->id);
        $this->getJson($next->json('items.next_page_url'))->assertOk()->assertJsonPath('items.data.0.id', $last->id);

        $second->forceFill(['status' => 'confirmed'])->save();
        $this->getJson($page->json('items.next_page_url'))->assertOk()
            ->assertJsonPath('as_of', self::AS_OF)
            ->assertJsonPath('items.total', 2)->assertJsonPath('items.data.0.id', $last->id);
        $this->smart($selection)->assertOk()->assertJsonPath('items.data.0.id', $last->id);
        $this->smart(['sort' => 'newest'] + $selection)->assertOk()->assertJsonPath('items.data.0.id', $outside->id);
    }

    public function test_navigation_stops_at_the_validated_page_limit_without_truncating_total(): void
    {
        $this->signIn();
        $this->partialMock(BookingPerformanceQuery::class)
            ->shouldReceive('snapshot')->once()->andReturn([
                'upcoming_pending_bookings' => ['value' => 10001],
                'past_start_pending_bookings' => ['value' => 0],
            ]);

        $items = $this->smart(['type' => 'upcoming_pending_bookings', 'per_page' => 1, 'page' => 10000])
            ->assertOk()->assertJsonPath('items.total', 10001)->assertJsonPath('items.last_page', 10000)
            ->assertJsonPath('items.next_page_url', null)->json('items');
        $this->assertStringContainsString('page=10000', $items['last_page_url']);
        $this->assertStringContainsString('page=9999', $items['prev_page_url']);
        foreach ($items['links'] as $link) {
            $this->assertStringNotContainsString('page=10001', $link['url'] ?? '');
        }
    }

    public function test_query_counts_are_bounded_and_legacy_contract_is_unchanged(): void
    {
        $this->signIn();
        foreach (range(1, 16) as $i) {
            $this->provider('Studio '.$i);
        }

        foreach ([[1, 3, null], [15, 3, null], [15, 4, 'Studio']] as [$size, $count, $search]) {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->smart(['per_page' => $size, 'search' => $search])->assertOk()->assertJsonCount($size, 'items.data');
            $this->assertCount($count, DB::getQueryLog());
            DB::disableQueryLog();
        }

        $legacy = $this->getJson(self::ENDPOINT.'?page=2')->assertOk()
            ->assertJsonPath('counts', ['pending_providers' => 16, 'upcoming_pending_bookings' => 0])
            ->assertJsonPath('type', 'pending_providers')
            ->assertJsonPath('items.total', 16)->assertJsonPath('items.per_page', 15)
            ->assertJsonCount(1, 'items.data');
        $this->assertSame(['type', 'counts', 'items'], array_keys($legacy->json()));
        $this->assertSame(['id', 'display_name', 'city', 'approval_status', 'created_at'], array_keys($legacy->json('items.data.0')));
        $this->assertStringContainsString('type=pending_providers', $legacy->json('items.prev_page_url'));
        $this->assertStringNotContainsString('as_of=', $legacy->json('items.prev_page_url'));
    }

    private function signIn(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'active']));
    }

    private function smart(array $filters = []): TestResponse
    {
        return $this->getJson(self::ENDPOINT.'?'.http_build_query($filters + ['view' => 'smart']));
    }

    private function provider(
        string $name,
        string $city = 'Amman',
        ?string $createdAt = '2026-11-02 00:00:00',
        string $accountStatus = 'active',
        string $approvalStatus = 'pending',
    ): ProviderProfile {
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider', 'status' => $accountStatus])->id,
            'display_name' => $name,
            'slug' => fake()->unique()->bothify('m41-########'),
            'city' => $city,
            'approval_status' => $approvalStatus,
            'created_at' => $createdAt,
        ]);
        $profile->save();

        return $profile;
    }

    private function booking(ProviderProfile $provider, User $customer, string $reference, ?string $startsAt, string $status = 'pending'): Booking
    {
        $booking = (new Booking)->forceFill([
            'provider_profile_id' => $provider->id,
            'customer_id' => $customer->id,
            'reference' => $reference,
            'status' => $status,
            'starts_at' => $startsAt,
            'total_amount' => '25.000',
            'subtotal_amount' => '25.000',
            'agreed_scope' => 'Studio booking',
        ]);
        $booking->save();

        return $booking;
    }
}
