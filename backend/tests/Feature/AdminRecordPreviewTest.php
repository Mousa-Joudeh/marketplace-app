<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Category;
use App\Models\Payment;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\MarketplacePerformanceQuery;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class AdminRecordPreviewTest extends TestCase
{
    use DatabaseTransactions;

    public function test_booking_and_payment_previews_return_only_operational_fields(): void
    {
        [$customer, $provider, $booking, $payment] = $this->bookingFixtures();
        $this->signIn();

        $bookingPath = '/api/admin/bookings/'.$booking->id;
        $paymentPath = '/api/admin/payments/'.$payment->id;
        $preview = $this->assertLeanPreview($bookingPath, 3, [
            'type', 'id', 'label', 'destination', 'status', 'starts_at', 'ends_at', 'related',
        ]);
        $preview->assertJsonPath('data.id', (string) $booking->id)
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.destination.path', '/bookings/'.$booking->id)
            ->assertJsonPath('data.related.customer.destination.path', '/users/'.$customer->id)
            ->assertJsonPath('data.related.provider.destination.path', '/providers/'.$provider->id)
            ->assertDontSee('private');
        $this->getJson($bookingPath)->assertOk()->assertJsonStructure(['data' => ['agreed_scope', 'items', 'payments']])
            ->assertJsonPath('data.id', $booking->id)->assertJsonPath('data.agreed_scope', 'private scope');

        $this->assertLeanPreview($paymentPath, 2, ['type', 'id', 'label', 'destination', 'status', 'transaction_type', 'related'])
            ->assertJsonPath('data.label', $payment->reference)
            ->assertJsonPath('data.related.booking.destination.path', '/bookings/'.$booking->id)
            ->assertDontSee('private')->assertJsonMissingPath('data.amount');
        $this->getJson($paymentPath)->assertOk()->assertJsonPath('data.id', $payment->id)
            ->assertJsonPath('data.amount', '25.000');
    }

    public function test_payment_list_validates_page_and_preserves_decimal_values_and_literal_filters(): void
    {
        [, , $booking, $payment] = $this->bookingFixtures();
        $payment->forceFill(['amount' => '0.001', 'reference' => 'preview-%_!-payment'])->saveOrFail();
        $this->signIn();
        $path = '/api/admin/payments';
        $this->getJson($path.'?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
        $this->getJson($path.'?page[]=1')->assertUnprocessable()->assertJsonValidationErrors('page');

        $filters = ['search' => '%_!', 'method' => 'stripe', 'status' => 'pending', 'transaction_type' => 'charge'];
        $this->getJson($path.'?'.http_build_query($filters + ['page' => 1]))->assertOk()
            ->assertJsonPath('total', 1)->assertJsonPath('data.0.amount', '0.001')
            ->assertJsonPath('data.0.currency', 'JOD')->assertJsonPath('data.0.booking.reference', $booking->reference)
            ->assertJsonMissingPath('data.0.idempotency_key')->assertJsonMissingPath('data.0.external_transaction_id');
        $this->getJson($path.'?'.http_build_query(array_replace($filters, ['transaction_type' => 'refund'])))
            ->assertOk()->assertJsonPath('total', 0);
    }

    public function test_catalog_previews_omit_images_and_respect_soft_deleted_relationships(): void
    {
        [, $provider] = $this->bookingFixtures();
        $this->signIn();
        $category = (new Category)->forceFill(['name' => 'Preview category', 'slug' => 'preview-category', 'is_active' => true]);
        $category->save();

        foreach (MarketplacePerformanceQuery::CATALOG_MODELS as $type => $model) {
            $fields = match ($type) {
                'spaces' => ['hourly_rate' => 25, 'address' => 'private address', 'city' => 'Amman', 'capacity' => 4],
                'services' => ['service_kind' => 'photo', 'location_mode' => 'onsite', 'pricing_unit' => 'fixed', 'price' => 25, 'is_addon_only' => false],
                'packages' => ['deliverables' => 'private deliverables', 'price' => 25],
            };
            $listing = (new $model)->forceFill($fields + [
                'provider_profile_id' => $provider->id, 'category_id' => $category->id, 'title' => 'Preview listing',
                'slug' => 'preview-'.$type, 'status' => 'published', 'description' => 'private description',
            ]);
            $listing->save();
            $path = '/api/admin/catalog/'.$type.'/'.$listing->id;
            $this->getJson('/api/admin/search?'.http_build_query(['q' => $listing->slug, 'types' => [$type]]))
                ->assertOk()->assertJsonPath("groups.{$type}.items.0.destination.path", '/'.$type.'/'.$listing->id);
            $this->assertLeanPreview($path, 3, ['type', 'id', 'label', 'destination', 'status', 'related'])
                ->assertJsonPath('data.destination.path', '/'.$type.'/'.$listing->id)
                ->assertJsonPath('data.related.provider.label', $provider->display_name)
                ->assertJsonPath('data.related.category.destination.path', '/categories/'.$category->id)
                ->assertDontSee('private');
            $this->getJson($path)->assertOk()->assertJsonCount(0, 'data.images')->assertJsonPath('data.description', 'private description');
            $listing->delete();
            $this->getJson($path.'?view=preview')->assertNotFound();
        }

        $provider->delete();
        $this->getJson('/api/admin/users/'.$provider->user_id.'?view=preview')->assertOk()->assertJsonPath('data.related.provider', null);
    }

    public function test_user_and_provider_previews_preserve_privacy_authorization_and_full_details(): void
    {
        [$customer, $provider] = $this->bookingFixtures();
        $providerPath = '/api/admin/providers/'.$provider->id;
        $accountPath = '/api/admin/users/'.$provider->user_id;

        $this->getJson($providerPath.'?view=preview')->assertUnauthorized();
        $this->actingAs($customer)->getJson($providerPath.'?view=preview')->assertForbidden();
        $this->actingAs((new User)->forceFill(['role' => 'admin', 'status' => 'suspended']))
            ->getJson($accountPath.'?view=preview')->assertForbidden();
        $this->signIn();

        $this->assertLeanPreview($accountPath, 2, ['type', 'id', 'label', 'destination', 'status', 'role', 'related'])
            ->assertJsonPath('data.related.provider.destination.path', '/providers/'.$provider->id)
            ->assertJsonMissingPath('data.email');
        $this->getJson($accountPath)->assertOk()->assertJsonStructure(['data' => ['email', 'provider_profile']]);
        $this->assertLeanPreview($providerPath, 2, ['type', 'id', 'label', 'destination', 'status', 'city', 'account_status', 'related'])
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.account_status', 'active')
            ->assertJsonPath('data.related.account.destination.path', '/users/'.$provider->user_id)
            ->assertDontSee('private');
        $this->getJson($providerPath)->assertOk()->assertJsonPath('data.public_address', 'private provider address');
        $this->getJson($providerPath.'?view=preview&include=account')->assertUnprocessable()->assertJsonValidationErrors('query');
        $this->getJson($providerPath.'?view[]=preview')->assertUnprocessable()->assertJsonValidationErrors('view');
        $this->getJson($providerPath.'?view=unsupported')->assertUnprocessable()->assertJsonValidationErrors('view');
        $this->json('GET', $providerPath.'?view=preview', ['view' => 'unsupported'])->assertOk()->assertJsonMissingPath('data.public_address');
        $this->getJson('/api/admin/providers/0?view=preview')->assertNotFound();

        $provider->user->delete();
        $this->getJson($accountPath.'?view=preview')->assertNotFound();
        $this->getJson($providerPath.'?view=preview')->assertOk()->assertJsonPath('data.account_status', null)
            ->assertJsonPath('data.related.account', null);
    }

    public function test_queue_record_and_snapshot_drill_down_open_the_same_booking(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02T07:00:00Z'));
        [, , $booking] = $this->bookingFixtures();
        $this->signIn();
        $metric = 'upcoming_pending_bookings';
        $batch = $this->getJson('/api/admin/analytics/batch?kpi_ids[]='.$metric)->assertOk();
        $drillDown = $batch->json('kpis.'.$metric.'.drill_down');
        $this->assertSame($batch->json('as_of'), $drillDown['filters']['pending_as_of']);
        $this->getJson('/api/admin'.$drillDown['path'].'?'.http_build_query($drillDown['filters']))->assertOk()
            ->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $booking->id);
        $queue = $this->getJson('/api/admin/work-queue?'.http_build_query([
            'view' => 'smart', 'type' => $metric, 'as_of' => $batch->json('as_of'),
        ]))->assertOk()->assertJsonPath('items.total', 1);
        $this->getJson('/api/admin'.$queue->json('items.data.0.record_url').'?view=preview')->assertOk()
            ->assertJsonPath('data.id', (string) $booking->id);
    }

    private function assertLeanPreview(string $path, int $queryCount, array $keys): TestResponse
    {
        DB::enableQueryLog();
        try {
            $response = $this->getJson($path.'?view=preview')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
            $queries = DB::getQueryLog();
            $this->assertCount($queryCount, $queries);
            foreach ($queries as $entry) {
                foreach (['select *', 'booking_items', 'catalog_images', 'external_transaction_id', 'idempotency_key'] as $excluded) {
                    $this->assertStringNotContainsString($excluded, strtolower($entry['query']));
                }
            }
            $this->assertEqualsCanonicalizing($keys, array_keys($response->json('data')));

            return $response;
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    }

    private function signIn(): void
    {
        $this->actingAs((new User)->forceFill(['id' => 1, 'role' => 'admin', 'status' => 'active']));
    }

    private function bookingFixtures(): array
    {
        $customer = User::factory()->create();
        $provider = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider', 'status' => 'active'])->id,
            'display_name' => 'Preview Provider', 'slug' => 'preview-provider', 'city' => 'Amman',
            'public_address' => 'private provider address', 'approval_status' => 'pending',
        ]);
        $provider->save();
        $booking = (new Booking)->forceFill([
            'customer_id' => $customer->id, 'provider_profile_id' => $provider->id, 'reference' => 'preview-booking',
            'status' => 'pending', 'total_amount' => '25.000', 'subtotal_amount' => '25.000', 'currency' => 'JOD',
            'agreed_scope' => 'private scope', 'starts_at' => '2026-12-02 08:00:00', 'ends_at' => '2026-12-02 09:00:00',
        ]);
        $booking->save();
        $payment = (new Payment)->forceFill([
            'booking_id' => $booking->id, 'method' => 'stripe', 'status' => 'pending', 'amount' => '25.000',
            'reference' => 'preview-payment', 'currency' => 'JOD', 'transaction_type' => 'charge',
            'idempotency_key' => 'private-idempotency-token', 'external_transaction_id' => 'private-external-id',
        ]);
        $payment->save();

        return [$customer, $provider, $booking, $payment];
    }
}
