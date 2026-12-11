<?php

namespace Tests\Feature\Customer;

use App\Models\Booking;
use App\Models\Category;
use App\Models\ProviderProfile;
use App\Models\Space;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerAvailabilityTest extends TestCase
{
    use DatabaseTransactions;

    public const DAY = '2090-01-02';

    public static function fixture(): array
    {
        [$customer, $owner, $booking] = CustomerBookingAccessTest::reservation('pending');
        $profile = $booking->providerProfile;
        $category = Category::create(['name' => 'M3 '.Str::ulid(), 'slug' => 'm3-'.Str::ulid(), 'is_active' => true]);
        $space = self::space($profile, $category);
        $profile->availabilities()->forceCreate([
            'kind' => 'weekly_open', 'day_of_week' => CarbonImmutable::parse(self::DAY)->dayOfWeekIso,
            'start_time' => '09:00', 'end_time' => '13:00', 'is_active' => true,
        ]);

        return [$customer, $owner, $booking, $category, $space];
    }

    public static function space(ProviderProfile $profile, Category $category): Space
    {
        return $profile->spaces()->forceCreate([
            'category_id' => $category->id, 'title' => 'M3 synthetic studio', 'address' => 'Fixture', 'city' => 'Amman',
            'slug' => 'm3-'.Str::ulid(), 'status' => 'published', 'provider_managed' => true,
            'hourly_rate' => '17.555', 'daily_rate' => '70.123', 'capacity' => 4, 'min_booking_minutes' => 30,
        ]);
    }

    public static function block(Booking $booking, Space $space): void
    {
        $booking->forceFill(['status' => 'confirmed', 'starts_at' => self::DAY.' 06:00:00', 'ends_at' => self::DAY.' 07:00:00'])->saveOrFail();
        $booking->items()->forceCreate([
            'space_id' => $space->id, 'item_role' => 'primary', 'title_snapshot' => $space->title,
            'quantity' => 1, 'unit_price' => '17.555', 'pricing_unit_snapshot' => 'hourly',
            'line_total_amount' => '17.555', 'starts_at' => $booking->starts_at, 'ends_at' => $booking->ends_at,
        ]);
    }

    public function test_public_slots_use_utc_intervals_and_confirmed_reservations(): void
    {
        [, $owner, $booking, , $space] = self::fixture();
        $url = '/api/marketplace/listings/spaces/'.$space->slug.'/availability';
        $query = '?'.http_build_query([
            'from' => self::DAY, 'until' => self::DAY, 'unit' => 'hourly', 'duration_minutes' => 60, 'participant_count' => 2,
        ]);

        $this->getJson($url.$query)->assertOk()->assertJsonPath('data.timezone', 'Asia/Amman')
            ->assertJsonPath('data.slots.0.local_date', self::DAY)
            ->assertJsonPath('data.slots.0.starts_at', self::DAY.'T06:00:00+00:00')
            ->assertJsonPath('data.slots.0.ends_at', self::DAY.'T07:00:00+00:00');
        self::block($booking, $space);
        $this->getJson($url.$query)->assertOk()->assertJsonPath('data.slots.0.starts_at', self::DAY.'T07:00:00+00:00');

        $space->forceFill(['status' => 'hidden'])->saveOrFail();
        $this->getJson($url.$query)->assertNotFound();
        $space->forceFill(['status' => 'published'])->saveOrFail();
        $owner->forceFill(['status' => 'suspended'])->saveOrFail();
        $this->getJson($url.$query)->assertNotFound();
    }

    public function test_availability_validates_bounds_capacity_and_buffer_configuration(): void
    {
        [, , , , $space] = self::fixture();
        $url = '/api/marketplace/listings/spaces/'.$space->slug.'/availability';
        $filters = ['from' => self::DAY, 'until' => self::DAY, 'unit' => 'hourly', 'duration_minutes' => 60, 'participant_count' => 1];
        $query = static fn (array $changes) => $url.'?'.http_build_query(array_replace($filters, $changes));

        $this->getJson($query(['duration_minutes' => 45]))->assertUnprocessable()->assertJsonValidationErrors('duration_minutes');
        $this->getJson($query(['until' => '2090-02-02']))->assertUnprocessable()->assertJsonValidationErrors('until');
        $this->getJson($query(['participant_count' => 5]))->assertUnprocessable()->assertJsonValidationErrors('participant_count');
        $this->getJson($query(['unit' => 'daily']))->assertUnprocessable()->assertJsonValidationErrors('duration_minutes');
        $space->forceFill(['booking_buffer_minutes' => 15])->saveOrFail();
        $this->getJson($query([]))->assertConflict();
    }
}
