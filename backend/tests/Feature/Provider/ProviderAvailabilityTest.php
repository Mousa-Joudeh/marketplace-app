<?php

namespace Tests\Feature\Provider;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ProviderAvailabilityTest extends TestCase
{
    use DatabaseTransactions;

    public function test_precedence_daily_intervals_and_confirmed_reservations(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $this->actingAs($owner, 'web');
        $scope = ['resource_type' => 'spaces', 'resource_id' => $space->id];
        $this->postJson('/api/provider/availability', [
            'kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '11:00',
        ])->assertCreated();
        $this->postJson('/api/provider/availability', $scope + [
            'kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '10:00', 'end_time' => '12:00',
        ])->assertCreated();
        $extra = $this->postJson('/api/provider/availability', [
            'kind' => 'extra_open', 'starts_at' => '2090-01-02T13:00:00+03:00', 'ends_at' => '2090-01-02T14:00:00+03:00',
        ])->assertCreated()->assertJsonPath('data.starts_at', '2090-01-02T10:00:00.000000Z')->json('data.id');
        $blocked = $this->postJson('/api/provider/availability', $scope + [
            'kind' => 'blocked', 'starts_at' => '2090-01-02T10:30:00+03:00', 'ends_at' => '2090-01-02T11:00:00+03:00',
        ])->assertCreated()->json('data.id');
        $path = '/api/provider/availability/slots?'.http_build_query($scope + ['from' => '2090-01-02', 'until' => '2090-01-02']);
        $hourly = $path.'&unit=hourly&duration_minutes=30';
        $this->getJson($path.'&unit=daily')->assertOk()->assertJsonPath('data.timezone', 'Asia/Amman')
            ->assertJsonCount(3, 'data.slots.0.intervals');
        $this->getJson($hourly)->assertOk()->assertJsonCount(5, 'data.slots')
            ->assertJsonPath('data.slots.0.starts_at', '2090-01-02T10:00:00+03:00')
            ->assertJsonPath('data.slots.1.starts_at', '2090-01-02T11:00:00+03:00');

        $booking = self::booking($profile, 'pending', '2090-01-02 10:00:00', '2090-01-02 10:30:00', ['space_id' => $space->id]);
        $this->getJson($hourly)->assertOk()->assertJsonCount(5, 'data.slots');
        $booking->forceFill(['status' => 'confirmed'])->saveOrFail();
        $this->getJson($hourly)->assertOk()->assertJsonCount(4, 'data.slots');
        $this->getJson($path.'&unit=daily')->assertOk()->assertJsonCount(0, 'data.slots');
        $this->deleteJson('/api/provider/availability/'.$extra)->assertConflict();
        $this->deleteJson('/api/provider/availability/'.$blocked)->assertNoContent();
        $this->getJson('/api/provider/availability?from=2090-01-02&until=2090-01-02&per_page=2')->assertOk()
            ->assertJsonPath('meta.total', 3);
    }

    public function test_package_slots_check_equipment_stock_at_peak_and_preserve_confirmed_stock(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $equipment = $profile->equipment()->forceCreate([
            'category_id' => $category->id, 'title' => 'Synthetic stock', 'stock_quantity' => 3, 'status' => 'draft', 'addon_price' => 0,
        ]);
        $this->actingAs($owner, 'web');
        $package = $this->postJson('/api/provider/packages', [
            'category_id' => $category->id, 'title' => 'Synthetic equipment kit', 'price' => 30,
            'deliverables' => 'Camera kit', 'session_duration_minutes' => 60, 'items' => [
                ['type' => 'equipment', 'id' => $equipment->id, 'quantity' => 2, 'is_optional' => false],
            ],
        ])->assertCreated()->json('data.id');
        $this->postJson('/api/provider/availability', [
            'kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '11:00',
        ])->assertCreated();
        $path = '/api/provider/availability/slots?'.http_build_query([
            'resource_type' => 'packages', 'resource_id' => $package, 'unit' => 'fixed', 'from' => '2090-01-02', 'until' => '2090-01-02',
        ]);
        self::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 06:30:00', ['equipment_id' => $equipment->id]);
        self::booking($profile, 'confirmed', '2090-01-02 06:30:00', '2090-01-02 07:00:00', ['equipment_id' => $equipment->id]);
        $this->getJson($path)->assertOk()->assertJsonCount(3, 'data.slots');
        self::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 06:30:00', ['equipment_id' => $equipment->id]);
        $this->getJson($path)->assertOk()->assertJsonCount(2, 'data.slots');
        $this->patchJson('/api/provider/equipment/'.$equipment->id, ['stock_quantity' => 1])->assertConflict();
        $this->assertSame(3, $equipment->fresh()->stock_quantity);
    }

    public static function booking(ProviderProfile $profile, string $status, string $start, string $end, array $resource): Booking
    {
        $customer = User::factory()->create();
        $booking = $profile->bookings()->forceCreate([
            'customer_id' => $customer->id, 'status' => $status, 'starts_at' => $start, 'ends_at' => $end,
            'reference' => (string) Str::ulid(), 'total_amount' => 10, 'subtotal_amount' => 10,
            'agreed_scope' => 'Synthetic reservation',
        ]);
        $booking->items()->forceCreate($resource + [
            'item_role' => 'primary', 'title_snapshot' => 'Synthetic', 'quantity' => 1,
            'unit_price' => 10, 'line_total_amount' => 10, 'pricing_unit_snapshot' => 'hourly',
        ]);

        return $booking;
    }
}
