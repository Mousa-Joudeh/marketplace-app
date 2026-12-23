<?php

namespace Tests\Feature\Provider;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class ProviderBookingTest extends TestCase
{
    use DatabaseTransactions;

    public function test_provider_confirms_daily_segments_and_preserves_the_quote(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $profile->availabilities()->createMany([
            ['kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '10:00'],
            ['kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '11:00', 'end_time' => '12:00'],
        ]);
        $booking = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 09:00:00', ['space_id' => $space->id]);
        $item = $booking->items()->firstOrFail();
        $item->forceFill(['pricing_unit_snapshot' => 'daily', 'details_snapshot' => ['quote' => 'saved']])->saveOrFail();
        $uri = '/api/provider/bookings/'.$booking->id;

        $this->actingAs($owner, 'web')->getJson('/api/provider/bookings?search='.$booking->reference)
            ->assertOk()->assertJsonPath('meta.total', 1);
        $this->getJson('/api/provider/bookings?search=%25')->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson($uri)->assertOk()->assertJsonPath('data.items.0.title_snapshot', 'Synthetic');
        $booking->forceFill(['participant_count' => 5])->saveOrFail();
        $this->postJson($uri.'/accept')->assertConflict();
        $booking->forceFill(['participant_count' => 4])->saveOrFail();
        $this->postJson($uri.'/accept')->assertOk()->assertJsonPath('data.status', 'confirmed')
            ->assertJsonPath('data.items.0.unit_price', '10.000');
        $this->postJson($uri.'/accept')->assertConflict();
        $this->assertEquals([
            ['starts_at' => '2090-01-02T06:00:00+00:00', 'ends_at' => '2090-01-02T07:00:00+00:00'],
            ['starts_at' => '2090-01-02T08:00:00+00:00', 'ends_at' => '2090-01-02T09:00:00+00:00'],
        ], $item->fresh()->details_snapshot['reservation_intervals']);
        $this->assertSame('saved', $item->fresh()->details_snapshot['quote']);
        $this->assertDatabaseHas('marketplace_activity_events', ['event_type' => 'provider.booking.accepted', 'subject_id' => $booking->id]);

        $this->postJson('/api/provider/availability', [
            'kind' => 'extra_open', 'starts_at' => '2090-01-02T10:00:00+03:00', 'ends_at' => '2090-01-02T11:00:00+03:00',
        ])->assertCreated();
        $gap = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 07:00:00', '2090-01-02 08:00:00', ['space_id' => $space->id]);
        $this->postJson('/api/provider/bookings/'.$gap->id.'/accept')->assertOk();
        $this->getJson('/api/provider/bookings/export')->assertUnprocessable();
        $this->getJson('/api/provider/bookings/invalid')->assertNotFound();
    }

    public function test_optional_equipment_is_checked_and_inconsistent_item_times_roll_back(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $space = ProviderCatalogTest::space($profile, $category);
        $equipment = $profile->equipment()->forceCreate([
            'category_id' => $category->id, 'title' => 'Camera', 'stock_quantity' => 3, 'status' => 'draft', 'addon_price' => 0,
        ]);
        $package = $profile->packages()->forceCreate([
            'category_id' => $category->id, 'title' => 'Package', 'slug' => $space->slug, 'price' => 20,
            'deliverables' => 'Kit', 'session_duration_minutes' => 60, 'delivery_turnaround_days' => 2, 'status' => 'draft',
        ]);
        $package->items()->forceCreate(['space_id' => $space->id, 'quantity' => 1, 'is_optional' => false]);
        $package->items()->forceCreate(['equipment_id' => $equipment->id, 'quantity' => 2, 'is_optional' => true]);
        $profile->availabilities()->create(['kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '11:00']);
        ProviderAvailabilityTest::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['equipment_id' => $equipment->id])
            ->items()->firstOrFail()->update(['quantity' => 3]);
        $booking = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['package_id' => $package->id]);
        $root = $booking->items()->firstOrFail();
        $root->forceFill(['pricing_unit_snapshot' => 'fixed'])->saveOrFail();
        $fields = [
            'parent_booking_item_id' => $root->id, 'item_role' => 'component', 'title_snapshot' => 'Component',
            'unit_price' => 0, 'line_total_amount' => 0, 'pricing_unit_snapshot' => 'fixed',
        ];
        $booking->items()->forceCreate($fields + ['space_id' => $space->id, 'quantity' => 1]);
        $gear = $booking->items()->forceCreate($fields + ['equipment_id' => $equipment->id, 'quantity' => 1]);
        $uri = '/api/provider/bookings/'.$booking->id.'/accept';

        $this->actingAs($owner, 'web')->postJson($uri)->assertConflict();
        $equipment->forceFill(['stock_quantity' => 4])->saveOrFail();
        $gear->update(['starts_at' => '2090-01-02 06:30:00']);
        $this->postJson($uri)->assertConflict();
        $this->assertNull($root->fresh()->details_snapshot);
        $this->assertSame('pending', $booking->fresh()->status);
        $this->assertDatabaseMissing('marketplace_activity_events', ['event_type' => 'provider.booking.accepted', 'subject_id' => $booking->id]);
        $gear->update(['starts_at' => null]);
        $this->postJson($uri)->assertOk()->assertJsonPath('data.delivery_due_at', '2090-01-04T07:00:00.000000Z');
        $this->assertSame(1, $gear->fresh()->quantity);
        $this->assertSame('10.000', $booking->fresh()->total_amount);
    }

    public function test_confirmation_rejects_repeated_exclusive_space_without_recording_reservations(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $space = ProviderCatalogTest::space($profile, $category);
        $package = $profile->packages()->forceCreate([
            'category_id' => $category->id, 'title' => 'Package', 'slug' => $space->slug, 'price' => 20,
            'deliverables' => 'Studio', 'session_duration_minutes' => 60, 'status' => 'draft',
        ]);
        foreach ([false, true] as $optional) {
            $package->items()->forceCreate(['space_id' => $space->id, 'quantity' => 1, 'is_optional' => $optional]);
        }
        $profile->availabilities()->create(['kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '11:00']);
        $booking = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['package_id' => $package->id]);
        $root = $booking->items()->firstOrFail();
        $root->forceFill(['pricing_unit_snapshot' => 'fixed'])->saveOrFail();
        $child = [
            'parent_booking_item_id' => $root->id, 'item_role' => 'component', 'title_snapshot' => 'Studio',
            'space_id' => $space->id, 'quantity' => 1, 'unit_price' => 0, 'line_total_amount' => 0,
            'pricing_unit_snapshot' => 'fixed',
        ];
        $booking->items()->forceCreate($child);
        $repeated = $booking->items()->forceCreate($child);

        $this->actingAs($owner, 'web')->postJson('/api/provider/bookings/'.$booking->id.'/accept')->assertConflict();
        $this->assertSame('pending', $booking->fresh()->status);
        $this->assertNull($root->fresh()->details_snapshot);
        $this->assertDatabaseMissing('marketplace_activity_events', ['event_type' => 'provider.booking.accepted', 'subject_id' => $booking->id]);

        $repeated->delete();
        $this->postJson('/api/provider/bookings/'.$booking->id.'/accept')->assertOk();
    }

    public function test_remote_service_slots_reserve_required_and_optional_equipment(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $service = $profile->services()->forceCreate([
            'category_id' => $category->id, 'title' => 'Remote Service', 'slug' => $profile->slug,
            'service_kind' => 'editing', 'location_mode' => 'remote', 'pricing_unit' => 'hourly',
            'price' => 30, 'is_addon_only' => false, 'status' => 'draft', 'delivery_turnaround_days' => 1,
        ]);
        $equipment = $profile->equipment()->forceCreate([
            'category_id' => $category->id, 'title' => 'Synthetic gear', 'stock_quantity' => 3, 'status' => 'draft', 'addon_price' => 0,
        ]);
        $service->serviceEquipment()->forceCreate(['equipment_id' => $equipment->id, 'quantity' => 1, 'is_optional' => false]);
        $service->serviceEquipment()->forceCreate(['equipment_id' => $equipment->id, 'quantity' => 2, 'is_optional' => true]);
        $profile->availabilities()->create(['kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '11:00']);
        $make = function (string $start, string $end, bool $optional) use ($profile, $service, $equipment) {
            $booking = ProviderAvailabilityTest::booking($profile, 'pending', $start, $end, ['service_id' => $service->id]);
            foreach ($optional ? [2, 1] : [1] as $quantity) {
                $booking->items()->forceCreate([
                    'equipment_id' => $equipment->id, 'parent_booking_item_id' => $booking->items()->firstOrFail()->id,
                    'item_role' => 'component', 'title_snapshot' => 'Gear', 'quantity' => $quantity,
                    'unit_price' => 0, 'line_total_amount' => 0, 'pricing_unit_snapshot' => 'hourly',
                ]);
            }

            return '/api/provider/bookings/'.$booking->id.'/accept';
        };
        $first = $make('2090-01-02 06:00:00', '2090-01-02 07:00:00', true);
        $overlap = $make('2090-01-02 06:30:00', '2090-01-02 07:00:00', false);
        $adjacent = $make('2090-01-02 07:00:00', '2090-01-02 07:30:00', false);
        $this->actingAs($owner, 'web')->postJson($first)->assertOk()
            ->assertJsonPath('data.delivery_due_at', '2090-01-03T07:00:00.000000Z');
        $this->postJson($overlap)->assertConflict();
        $this->postJson($adjacent)->assertOk();
    }

    public function test_foreign_and_ineligible_access_and_pending_rejection(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        [$foreign] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $booking = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $uri = '/api/provider/bookings/'.$booking->id;
        $this->getJson($uri)->assertUnauthorized();
        $this->actingAs($foreign, 'web')->getJson($uri)->assertNotFound();
        $this->postJson($uri.'/reject')->assertNotFound();
        Auth::forgetGuards();
        $this->actingAs($owner, 'web')->postJson($uri.'/reject', ['reason' => str_repeat('x', 1001)])->assertUnprocessable();
        $this->postJson($uri.'/reject', ['reason' => 'Unavailable'])->assertOk()->assertJsonPath('data.rejection_reason', 'Unavailable');
        $this->postJson($uri.'/reject')->assertConflict();
        $profile->forceFill(['approval_status' => 'pending'])->saveOrFail();
        $this->getJson($uri)->assertForbidden();
    }
}
