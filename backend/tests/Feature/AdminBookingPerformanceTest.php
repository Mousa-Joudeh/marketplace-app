<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\ProviderProfile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class AdminBookingPerformanceTest extends TestCase
{
    use DatabaseTransactions;

    private const REPORT = '/api/admin/analytics?include=booking_performance';

    private const BOOKINGS = '/api/admin/bookings';

    public function test_snapshot_matches_status_and_time_drill_downs_and_existing_work_queue(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00.500000 UTC'));
        $this->signIn();
        $attributes = $this->bookingAttributes();
        $past = $this->booking($attributes, 'pending', '2026-12-02 06:59:59');
        $first = $this->booking($attributes, 'pending', '2026-12-02 07:00:00');
        $last = $this->booking($attributes, 'pending', '2026-12-03 07:00:00');
        $later = $this->booking($attributes, 'pending', '2026-12-03 07:00:01');
        $unscheduled = $this->booking($attributes, 'pending', null);
        $confirmed = $this->booking($attributes, 'confirmed', '2026-12-02 08:00:00');
        $this->booking($attributes, '', null);
        $this->booking($attributes, "\t", null);

        $report = $this->getJson(self::REPORT.'&date_from=2026-11-25&date_to=2026-11-25')
            ->assertOk()
            ->assertJsonPath('totals.new_bookings', 8)
            ->assertJsonPath('new_bookings_comparison.current.value', 8)
            ->assertJsonPath('booking_performance.as_of', '2026-12-02T07:00:00Z')
            ->assertJsonMissingPath('booking_performance.previous')
            ->json();
        $snapshot = $report['booking_performance'];
        $this->assertSame(1, $snapshot['pending_without_start']);
        $this->assertSame(8, array_sum(array_column($snapshot['status_distribution'], 'value')));
        $distribution = array_column($snapshot['status_distribution'], null, 'status');
        $this->assertSame(['status' => null, 'value' => 2, 'filters' => null], $distribution['']);

        foreach ([
            [$snapshot['pending_bookings'], [$unscheduled->id, $later->id, $last->id, $first->id, $past->id]],
            [$snapshot['upcoming_pending_bookings'], [$last->id, $first->id]],
            [$snapshot['past_start_pending_bookings'], [$past->id]],
            [$distribution['confirmed'], [$confirmed->id]],
        ] as [$metric, $ids]) {
            $this->assertSame(count($ids), $metric['value']);
            $list = $this->getJson(self::BOOKINGS.'?'.http_build_query($metric['filters']))
                ->assertOk()->assertJsonPath('total', $metric['value']);
            $this->assertSame($ids, array_column($list->json('data'), 'id'));
        }

        $upcoming = $snapshot['upcoming_pending_bookings']['filters'];
        $this->getJson(self::BOOKINGS.'?'.http_build_query($upcoming + ['status' => 'confirmed']))
            ->assertOk()->assertJsonPath('total', 0);
        $this->getJson(self::BOOKINGS.'?'.http_build_query($upcoming + ['date_from' => '2026-12-03']))
            ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $last->id);

        $queue = $this->getJson('/api/admin/work-queue?type=upcoming_pending_bookings')->assertOk()
            ->assertJsonPath('type', 'upcoming_pending_bookings')
            ->assertJsonPath('counts.upcoming_pending_bookings', 2)
            ->assertJsonPath('items.total', 2);
        $this->assertSame([$first->id, $last->id], array_column($queue->json('items.data'), 'id'));
    }

    public function test_empty_snapshot_and_legacy_contracts(): void
    {
        $this->signIn();
        $report = $this->getJson(self::REPORT)->assertOk()
            ->assertJsonPath('booking_performance.pending_bookings.value', 0)
            ->assertJsonPath('booking_performance.upcoming_pending_bookings.value', 0)
            ->assertJsonPath('booking_performance.past_start_pending_bookings.value', 0)
            ->assertJsonPath('booking_performance.pending_without_start', 0)
            ->assertJsonPath('booking_performance.status_distribution', []);

        foreach (['pending_bookings', 'upcoming_pending_bookings', 'past_start_pending_bookings'] as $metric) {
            $this->getJson(self::BOOKINGS.'?'.http_build_query($report->json('booking_performance.'.$metric.'.filters')))
                ->assertOk()->assertJsonPath('total', 0);
        }

        $this->getJson('/api/admin/analytics')->assertOk()
            ->assertJsonMissingPath('booking_performance')->assertJsonMissingPath('new_bookings_comparison');
        $this->getJson('/api/admin/analytics?include=new_bookings_comparison')->assertOk()
            ->assertJsonPath('new_bookings_comparison.current.value', 0)->assertJsonMissingPath('booking_performance');
        $this->getJson('/api/admin/work-queue')->assertOk()
            ->assertJsonPath('type', 'pending_providers')
            ->assertJsonPath('counts', ['pending_providers' => 0, 'upcoming_pending_bookings' => 0])
            ->assertJsonPath('items.total', 0);
    }

    public function test_access_and_new_filter_validation(): void
    {
        $this->getJson(self::REPORT)->assertUnauthorized();
        $this->getJson(self::BOOKINGS.'?pending_scope=past_start&pending_as_of=2026-12-02T07:00:00Z')
            ->assertUnauthorized();

        $this->actingAs(User::factory()->create(['role' => 'customer', 'status' => 'active']));
        $this->getJson(self::REPORT)->assertForbidden();
        $this->getJson(self::BOOKINGS.'?pending_scope=past_start&pending_as_of=2026-12-02T07:00:00Z')
            ->assertForbidden();

        $this->signIn();
        foreach ([
            ['pending_scope=upcoming', 'pending_as_of'],
            ['pending_as_of=2026-12-02T07:00:00Z', 'pending_scope'],
            ['pending_scope=all&pending_as_of=2026-12-02T07:00:00Z', 'pending_scope'],
            ['pending_scope=upcoming&pending_as_of=2026-12-02T10:00:00%2B03:00', 'pending_as_of'],
        ] as [$query, $invalidField]) {
            $this->getJson(self::BOOKINGS.'?'.$query)
                ->assertUnprocessable()->assertJsonValidationErrors($invalidField);
        }
        $this->travelTo(CarbonImmutable::parse('2026-12-02 07:00:00 UTC'));
        $this->getJson(self::REPORT.'&date_from=2026-12-03&date_to=2026-12-03')
            ->assertUnprocessable()->assertJsonValidationErrors('date_to');
    }

    private function signIn(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'status' => 'active']));
    }

    private function bookingAttributes(): array
    {
        $provider = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider'])->id,
            'display_name' => 'M3 Booking Studio',
            'slug' => 'm3-booking-studio',
            'city' => 'Amman',
            'approval_status' => 'approved',
        ]);
        $provider->save();

        return [
            'customer_id' => User::factory()->create()->id,
            'provider_profile_id' => $provider->id,
            'total_amount' => '25.000',
            'subtotal_amount' => '25.000',
            'agreed_scope' => 'Studio booking',
            'created_at' => '2026-11-25 10:00:00',
        ];
    }

    private function booking(array $attributes, string $status, ?string $startsAt): Booking
    {
        $booking = (new Booking)->forceFill($attributes + [
            'reference' => fake()->unique()->bothify('M32-########'),
            'status' => $status,
            'starts_at' => $startsAt,
        ]);
        $booking->save();

        return $booking;
    }
}
