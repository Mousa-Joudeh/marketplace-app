<?php

namespace Tests\Feature\Customer;

use App\Models\Booking;
use App\Models\BookingItem;
use App\Models\Payment;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerBookingQuoteTest extends TestCase
{
    use DatabaseTransactions;

    private const DAY = CustomerAvailabilityTest::DAY;

    public function test_hourly_quote_is_server_priced_rounds_half_a_fils_and_creates_no_records(): void
    {
        [$customer, , $booking, , $space] = CustomerAvailabilityTest::fixture();
        $url = '/api/customer/quotes/spaces/'.$space->slug;
        $slot = [
            'unit' => 'hourly', 'participant_count' => 2,
            'starts_at' => self::DAY.'T09:00:00+03:00', 'ends_at' => self::DAY.'T06:30:00Z',
        ];
        $counts = [Booking::count(), BookingItem::count(), Payment::count()];
        $this->postJson($url, $slot)->assertUnauthorized();
        $this->actingAs($customer, 'web')->postJson($url, $slot + ['total' => '0.001'])
            ->assertUnprocessable()->assertJsonValidationErrors('request');
        $this->postJson($url, $slot)->assertOk()
            ->assertJsonPath('data.binding', false)->assertJsonPath('data.capacity_reserved', false)
            ->assertJsonPath('data.pricing.currency', 'JOD')->assertJsonPath('data.pricing.unit_price', '17.555')
            ->assertJsonPath('data.pricing.total', '8.778')->assertJsonPath('data.pricing.billable_minutes', 30);
        $this->assertSame($counts, [Booking::count(), BookingItem::count(), Payment::count()]);

        $this->postJson($url, array_replace($slot, ['starts_at' => self::DAY.'T06:15:00Z', 'ends_at' => self::DAY.'T06:45:00Z']))->assertConflict();
        $this->postJson($url, array_replace($slot, ['ends_at' => '2090-01-03T06:30:00Z']))->assertUnprocessable();
        CustomerAvailabilityTest::block($booking, $space);
        $this->postJson($url, $slot)->assertConflict();
    }

    public function test_daily_quote_uses_all_effective_intervals_and_charges_one_day(): void
    {
        [$customer, , $booking, , $space] = CustomerAvailabilityTest::fixture();
        $booking->providerProfile->availabilities()->forceCreate([
            'kind' => 'blocked', 'starts_at' => self::DAY.' 08:00:00', 'ends_at' => self::DAY.' 09:00:00', 'is_active' => true,
        ]);
        $url = '/api/customer/quotes/spaces/'.$space->slug;
        $payload = [
            'unit' => 'daily', 'participant_count' => 4,
            'starts_at' => self::DAY.'T06:00:00+00:00', 'ends_at' => self::DAY.'T10:00:00+00:00',
        ];

        $this->actingAs($customer, 'web')->postJson($url, $payload)->assertOk()
            ->assertJsonPath('data.pricing.total', '70.123')->assertJsonPath('data.pricing.billable_minutes', null)
            ->assertJsonCount(2, 'data.slot.intervals')
            ->assertJsonPath('data.slot.intervals.0.ends_at', self::DAY.'T08:00:00+00:00')
            ->assertJsonPath('data.slot.intervals.1.starts_at', self::DAY.'T09:00:00+00:00');
        $this->postJson($url, array_replace($payload, ['ends_at' => self::DAY.'T08:00:00+00:00']))->assertConflict();
    }

    public function test_package_quote_checks_composition_capacity_stock_and_included_schedule(): void
    {
        [$customer, , $booking, $category, $space] = CustomerAvailabilityTest::fixture();
        $profile = $booking->providerProfile;
        $package = $profile->packages()->forceCreate([
            'category_id' => $category->id, 'title' => 'M3 production package', 'slug' => 'm3-'.Str::ulid(),
            'status' => 'published', 'provider_managed' => true, 'deliverables' => 'Synthetic production',
            'price' => '91.013', 'session_duration_minutes' => 60, 'max_participants' => 8,
            'bookable_from' => self::DAY.' 06:00:00', 'bookable_until' => self::DAY.' 13:00:00',
        ]);
        $equipment = $profile->equipment()->forceCreate([
            'category_id' => $category->id, 'title' => 'Fixture light', 'stock_quantity' => 2,
            'out_of_service_quantity' => 0, 'addon_price' => '50.000', 'status' => 'draft',
        ]);
        $package->items()->forceCreate(['space_id' => $space->id, 'quantity' => 1, 'is_optional' => false]);
        $package->items()->forceCreate(['equipment_id' => $equipment->id, 'quantity' => 2, 'is_optional' => false]);
        $url = '/api/customer/quotes/packages/'.$package->slug;
        $payload = [
            'unit' => 'fixed', 'participant_count' => 4,
            'starts_at' => self::DAY.'T06:00:00Z', 'ends_at' => self::DAY.'T07:00:00Z',
        ];

        $this->actingAs($customer, 'web')->postJson($url, $payload)->assertOk()
            ->assertJsonPath('data.pricing.total', '91.013')->assertJsonPath('data.participant_limit', 4);
        $this->postJson($url, $payload + ['add_ons' => []])->assertUnprocessable()->assertJsonValidationErrors('request');
        $this->postJson($url, array_replace($payload, ['participant_count' => 5]))->assertUnprocessable();
        $this->postJson($url, array_replace($payload, ['ends_at' => self::DAY.'T07:30:00Z']))->assertConflict();

        $equipment->forceFill(['out_of_service_quantity' => 1])->saveOrFail();
        $this->postJson($url, $payload)->assertConflict();
        $equipment->forceFill(['out_of_service_quantity' => 0])->saveOrFail();
        CustomerAvailabilityTest::block($booking, $space);
        $this->postJson($url, $payload)->assertConflict();

        $package->items()->whereNotNull('space_id')->delete();
        [, , $other] = CustomerBookingAccessTest::reservation('pending');
        $foreignSpace = CustomerAvailabilityTest::space($other->providerProfile, $category);
        $package->items()->forceCreate(['space_id' => $foreignSpace->id, 'quantity' => 1, 'is_optional' => false]);
        $this->postJson($url, $payload)->assertConflict();
    }

    public function test_add_on_only_services_and_totals_outside_money_range_are_rejected(): void
    {
        [$customer, , $booking, $category, $space] = CustomerAvailabilityTest::fixture();
        $service = $booking->providerProfile->services()->forceCreate([
            'category_id' => $category->id, 'title' => 'Fixture service', 'slug' => 'm3-'.Str::ulid(),
            'service_kind' => 'production', 'location_mode' => 'remote', 'pricing_unit' => 'fixed',
            'price' => '12.000', 'estimated_duration_minutes' => 60, 'is_addon_only' => true,
            'status' => 'published', 'provider_managed' => true,
        ]);
        $payload = ['unit' => 'fixed', 'participant_count' => 1, 'starts_at' => self::DAY.'T06:00:00Z', 'ends_at' => self::DAY.'T07:00:00Z'];

        $this->actingAs($customer, 'web')->postJson('/api/customer/quotes/services/'.$service->slug, $payload)
            ->assertUnprocessable()->assertJsonValidationErrors('unit');
        $service->forceFill(['is_addon_only' => false])->saveOrFail();
        $this->postJson('/api/customer/quotes/services/'.$service->slug, $payload)->assertOk()
            ->assertJsonPath('data.pricing.total', '12.000')
            ->assertJsonPath('data.participant_limit', null);

        $space->forceFill(['hourly_rate' => '999999999.999'])->saveOrFail();
        $availability = '?'.http_build_query([
            'from' => self::DAY, 'until' => self::DAY, 'unit' => 'hourly', 'duration_minutes' => 120, 'participant_count' => 1,
        ]);
        $this->getJson('/api/marketplace/listings/spaces/'.$space->slug.'/availability'.$availability)->assertConflict();
        $this->postJson('/api/customer/quotes/spaces/'.$space->slug,
            array_replace($payload, ['unit' => 'hourly', 'ends_at' => self::DAY.'T08:00:00Z']))->assertConflict();
    }
}
