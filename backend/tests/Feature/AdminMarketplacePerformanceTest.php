<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Category;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\MarketplacePerformanceQuery;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminMarketplacePerformanceTest extends TestCase
{
    use DatabaseTransactions;

    private const REPORT = '/api/admin/analytics/marketplace';

    public function test_participation_counts_each_entity_once_and_reconciles_returning_customers(): void
    {
        $this->signIn();
        $returning = User::factory()->create(['status' => 'suspended']);
        $firstTime = User::factory()->create();
        $deleted = User::factory()->create();
        $provider = $this->provider();
        $otherProvider = $this->provider('pending');
        $deletedProvider = $this->provider();

        $this->booking($returning, $provider, '2026-11-29 20:59:59');
        $this->booking($returning, $provider, '2026-11-29 21:00:00');
        $this->booking($returning, $provider, '2026-11-30 22:00:00');
        $this->booking($firstTime, $otherProvider, '2026-12-01 20:59:59');
        $this->booking($returning, $provider, '2026-12-01 21:00:00');
        $this->booking($deleted, $deletedProvider, '2026-11-30 10:00:00');
        $deleted->delete();
        $deletedProvider->delete();

        $report = $this->getJson(self::REPORT.'?date_from=2026-11-30&date_to=2026-12-01')
            ->assertOk()
            ->assertJsonPath('period.booking_customers.current.value', 2)
            ->assertJsonPath('period.booking_customers.previous.value', 1)
            ->assertJsonPath('period.returning_customers.current.value', 1)
            ->assertJsonPath('period.returning_customers.previous.value', 0)
            ->assertJsonPath('period.returning_customers.percent_change', null)
            ->assertJsonPath('period.providers_receiving_bookings.current.value', 2)
            ->assertJsonPath('period.providers_receiving_bookings.previous.value', 1)
            ->json();

        $this->assertList('/users', $report['period']['booking_customers']['current'], [$returning->id, $firstTime->id]);
        $this->assertList('/users', $report['period']['booking_customers']['previous'], [$returning->id]);
        $this->assertList('/users', $report['period']['returning_customers']['current'], [$returning->id]);
        $this->assertList('/users', $report['period']['returning_customers']['previous'], []);
        $this->assertList('/providers', $report['period']['providers_receiving_bookings']['current'], [$provider->id, $otherProvider->id]);
        $this->assertList('/providers', $report['period']['providers_receiving_bookings']['previous'], [$provider->id]);
        $this->getJson('/api/admin/providers')->assertOk()->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', $otherProvider->id);
    }

    public function test_growth_reports_match_lists_across_repeated_midnight_and_mysql_session_timezones(): void
    {
        $this->signIn();
        $original = DB::selectOne('SELECT @@session.time_zone AS timezone')->timezone;

        try {
            DB::statement('SET SESSION time_zone = ?', ['+00:00']);
            $before = User::factory()->create(['created_at' => '2021-10-28 20:59:59']);
            $first = User::factory()->create(['created_at' => '2021-10-28 21:00:00']);
            $second = User::factory()->create(['created_at' => '2021-10-28 22:00:00']);
            User::factory()->create(['created_at' => '2021-10-29 22:00:00']);
            User::factory()->create(['created_at' => '2021-10-29 04:00:00'])->delete();
            $provider1 = $this->provider('pending', '2021-10-28 21:00:00');
            $provider2 = $this->provider('approved', '2021-10-28 22:00:00');
            $this->provider('approved', '2021-10-29 04:00:00')->delete();
            $this->booking($first, $provider1, '2021-10-28 21:00:00');
            $this->booking($second, $provider2, '2021-10-29 22:00:00');

            $results = [];
            foreach (['+00:00', '+03:00'] as $timezone) {
                DB::statement('SET SESSION time_zone = ?', [$timezone]);
                $report = $this->getJson(self::REPORT.'?date_from=2021-10-28&date_to=2021-10-29')
                    ->assertOk()
                    ->assertJsonPath('period.new_customer_accounts.current.value', 3)
                    ->assertJsonPath('period.new_provider_profiles.current.value', 2)
                    ->assertJsonPath('period.booking_customers.current.value', 1)
                    ->assertJsonPath('period.providers_receiving_bookings.current.value', 1)
                    ->assertJsonPath('daily.0.new_customer_accounts.value', 1)
                    ->assertJsonPath('daily.1.new_customer_accounts.value', 2)
                    ->assertJsonPath('daily.1.new_customer_accounts.filters.period_from', '2021-10-28T21:00:00Z')
                    ->assertJsonPath('daily.1.new_customer_accounts.filters.period_before', '2021-10-29T22:00:00Z')
                    ->json();
                $results[] = $report['daily'];
                $this->assertList('/users', $report['daily'][0]['new_customer_accounts'], [$before->id]);
                $this->assertList('/users', $report['daily'][1]['new_customer_accounts'], [$first->id, $second->id]);
                $this->assertList('/users', $report['period']['new_customer_accounts']['current'], [$before->id, $first->id, $second->id]);
                $this->assertList('/providers', $report['daily'][1]['new_provider_profiles'], [$provider1->id, $provider2->id]);
                $this->assertList('/users', $report['period']['booking_customers']['current'], [$first->id]);
                $this->assertList('/providers', $report['period']['providers_receiving_bookings']['current'], [$provider1->id]);
            }
            $this->assertSame($results[0], $results[1]);
        } finally {
            DB::statement('SET SESSION time_zone = ?', [$original]);
        }
    }

    public function test_supply_requires_eligibility_and_published_is_distinct_from_eligible(): void
    {
        $this->signIn();
        $eligible = $this->provider();
        $onlyIneligible = $this->provider();
        $withoutListings = $this->provider();
        $suspended = $this->provider(account: ['status' => 'suspended']);
        $wrongRole = $this->provider(account: ['role' => 'customer']);
        $deletedAccount = $this->provider();
        $deletedAccount->user->delete();
        $deletedProfile = $this->provider();
        $deletedProfile->delete();
        $pending = $this->provider('pending');
        $activeCategory = $this->category(true);
        $inactiveCategory = $this->category(false);
        $deletedCategory = $this->category(true);
        $deletedCategory->delete();

        $eligibleIds = [];
        foreach (array_keys(MarketplacePerformanceQuery::SUPPLY_METRICS) as $type) {
            $eligibleIds[$type] = $this->listing($type, $eligible, $activeCategory)->id;
            $this->listing($type, $onlyIneligible, $inactiveCategory);
            $this->listing($type, $eligible, $deletedCategory);
            foreach ([$suspended, $wrongRole, $deletedAccount, $deletedProfile, $pending] as $profile) {
                $this->listing($type, $profile, $activeCategory);
            }
            $this->listing($type, $withoutListings, $activeCategory, 'draft');
            $this->listing($type, $withoutListings, $activeCategory)->delete();
        }

        $report = $this->getJson(self::REPORT.'?date_from=2021-03-26&date_to=2021-03-27')
            ->assertOk()
            ->assertJsonPath('daily.0.new_customer_accounts.value', 0)
            ->assertJsonPath('daily.1.date', '2021-03-27')
            ->assertJsonMissingPath('snapshot.approved_active_providers.previous')
            ->json();
        $snapshot = $report['snapshot'];
        $this->assertList('/providers', $snapshot['approved_active_providers'], [$eligible->id, $onlyIneligible->id, $withoutListings->id]);
        $this->assertList('/providers', $snapshot['providers_without_published_listings'], [$withoutListings->id]);
        foreach (MarketplacePerformanceQuery::SUPPLY_METRICS as $type => $id) {
            $this->assertList('/catalog/'.$type, $snapshot[$id], [$eligibleIds[$type]]);
        }
        $this->getJson(self::REPORT.'?date_from=2026-11-25&date_to=2026-11-26')
            ->assertOk()->assertJsonPath('snapshot', $snapshot);
        $this->getJson('/api/admin/catalog/spaces?status=published')->assertOk()->assertJsonPath('total', 8);
        $this->assertStringContainsString('non-deleted', $report['population_note']);
    }

    public function test_partial_day_uses_the_same_cutoff_for_current_and_previous_period(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00 UTC'));
        $this->signIn();
        $customer = User::factory()->create();
        $provider = $this->provider();
        $this->booking($customer, $provider, '2026-12-01 06:59:59');
        $this->booking($customer, $provider, '2026-12-02 07:00:00');

        $this->getJson(self::REPORT.'?date_from=2026-12-02&date_to=2026-12-02')
            ->assertOk()->assertJsonPath('is_partial', true)
            ->assertJsonPath('period.booking_customers.current.value', 0)
            ->assertJsonPath('period.booking_customers.previous.value', 1)
            ->assertJsonPath('period.booking_customers.previous.filters.period_before', '2026-12-01T07:00:00Z');
    }

    public function test_authorization_and_filter_validation(): void
    {
        $this->getJson(self::REPORT)->assertUnauthorized();
        $this->actingAs(User::factory()->create(['status' => 'active']))->getJson(self::REPORT)->assertForbidden();
        $this->signIn();
        $this->getJson(self::REPORT.'?date_from=2026-01-01&date_to=2026-04-01')->assertUnprocessable();
        $this->getJson(self::REPORT.'?date_from=2030-01-01&date_to=2030-01-01')->assertUnprocessable();
        $this->getJson('/api/admin/users?marketplace_metric=booking_customers')->assertUnprocessable();
        $this->getJson('/api/admin/users?marketplace_metric=approved_active_providers')->assertUnprocessable();
        $this->getJson('/api/admin/providers?marketplace_metric=approved_active_providers&period_from=2021-01-01T00:00:00Z')
            ->assertUnprocessable();
        $this->getJson('/api/admin/users?marketplace_metric=booking_customers&period_from=2021-01-01T00:00:00Z&period_before=2021-04-30T00:00:00Z')
            ->assertUnprocessable();
        $this->getJson('/api/admin/catalog/spaces?eligibility=unsupported')->assertUnprocessable();
    }

    private function signIn(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'active']));
    }

    private function assertList(string $path, array $metric, array $ids): void
    {
        $this->assertSame(count($ids), $metric['value']);
        $list = $this->getJson('/api/admin'.$path.'?'.http_build_query($metric['filters']))
            ->assertOk()->assertJsonPath('total', $metric['value']);
        $this->assertEqualsCanonicalizing($ids, array_column($list->json('data'), 'id'));
    }

    private function provider(string $approval = 'approved', ?string $createdAt = null, array $account = []): ProviderProfile
    {
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create($account + ['role' => 'provider'])->id,
            'display_name' => 'Marketplace fixture',
            'slug' => fake()->unique()->bothify('m33-########'),
            'city' => 'Amman',
            'approval_status' => $approval,
        ]);
        if ($createdAt !== null) {
            $profile->created_at = $createdAt;
        }
        $profile->save();

        return $profile;
    }

    private function booking(User $customer, ProviderProfile $profile, string $createdAt): void
    {
        (new Booking)->forceFill([
            'customer_id' => $customer->id, 'provider_profile_id' => $profile->id,
            'reference' => fake()->unique()->bothify('M33-########'),
            'status' => 'rejected', 'subtotal_amount' => '25.000', 'total_amount' => '25.000',
            'agreed_scope' => 'Marketplace verification', 'created_at' => $createdAt,
        ])->save();
    }

    private function category(bool $active): Category
    {
        $name = fake()->unique()->bothify('M33 Category ########.???');
        $category = (new Category)->forceFill(['name' => $name, 'slug' => $name, 'is_active' => $active]);
        $category->save();

        return $category;
    }

    private function listing(string $type, ProviderProfile $profile, Category $category, string $status = 'published')
    {
        $fields = match ($type) {
            'spaces' => ['hourly_rate' => 25, 'address' => 'Fixture address', 'city' => 'Amman', 'capacity' => 4],
            'services' => ['service_kind' => 'photo', 'location_mode' => 'onsite', 'pricing_unit' => 'fixed', 'price' => 25, 'is_addon_only' => false],
            'packages' => ['deliverables' => 'Fixture deliverables', 'price' => 25],
        };
        $model = MarketplacePerformanceQuery::CATALOG_MODELS[$type];
        $listing = (new $model)->forceFill($fields + [
            'provider_profile_id' => $profile->id, 'category_id' => $category->id, 'title' => 'Marketplace fixture',
            'slug' => fake()->unique()->bothify('m33-########'), 'status' => $status,
        ]);
        $listing->save();

        return $listing;
    }
}
