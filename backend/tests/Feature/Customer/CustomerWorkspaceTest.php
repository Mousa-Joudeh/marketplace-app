<?php

namespace Tests\Feature\Customer;

use App\Actions\Booking\TransitionBooking;

use App\Models\Category;
use App\Models\User;
use App\Services\Provider\ProviderBookingActivity;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerWorkspaceTest extends TestCase
{
    use DatabaseTransactions;

    public function test_favorites_are_idempotent_unambiguous_and_respect_catalog_visibility(): void
    {
        [$customer, $owner, $booking] = CustomerBookingAccessTest::reservation();
        $category = Category::create(['name' => 'M2 studios', 'slug' => 'm2-'.Str::ulid(), 'is_active' => true]);
        $space = $booking->providerProfile->spaces()->forceCreate([
            'category_id' => $category->id, 'slug' => 'm2-'.Str::ulid(), 'title' => 'M2 studio',
            'city' => 'Amman', 'address' => 'Synthetic', 'capacity' => 3, 'hourly_rate' => '30.000',
            'status' => 'published', 'provider_managed' => true,
        ]);
        $url = '/api/customer/favorites/spaces/'.$space->id;
        $data = ['notes' => 'Client shortlist', 'sort_order' => 2];

        $this->putJson($url, $data)->assertUnauthorized();
        $this->actingAs($owner, 'web')->putJson($url, $data)->assertForbidden();
        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->putJson($url, $data + ['service_id' => 1])->assertUnprocessable();
        $this->putJson($url, $data)->assertCreated()->assertJsonPath('data.available', true);
        $this->putJson($url, $data)->assertOk();
        $this->assertSame(1, $customer->favorite->items()->count());
        $this->assertDatabaseHas('favorite_items', ['space_id' => $space->id, 'service_id' => null, 'package_id' => null]);

        $other = User::factory()->create(['status' => 'active']);
        Auth::forgetGuards();
        $this->actingAs($other, 'web')->getJson('/api/customer/favorites')->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson($url)->assertNoContent();
        $space->forceFill(['status' => 'hidden'])->saveOrFail();

        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->getJson('/api/customer/favorites?type=spaces')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.available', false)->assertJsonPath('data.0.listing', null);
        $this->putJson($url, $data)->assertNotFound();
        $this->deleteJson($url)->assertNoContent();
        $this->deleteJson($url)->assertNoContent();
        $this->assertDatabaseMissing('favorite_items', ['space_id' => $space->id]);
    }

    public function test_activity_includes_only_allowlisted_owned_booking_events(): void
    {
        [$customer, $owner, $own] = CustomerBookingAccessTest::reservation();
        [, $otherOwner, $foreign] = CustomerBookingAccessTest::reservation();
        $activity = app(ProviderBookingActivity::class);
        $activity->record('booking.accepted', $own, $owner->id);
        $activity->record('booking.rejected', $foreign, $otherOwner->id);
        $activity->record('booking.internal_event', $own, $owner->id);

        $this->actingAs($customer, 'web')->getJson('/api/customer/activity')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.type', 'booking.confirmed')
            ->assertJsonPath('data.0.booking_id', (string) $own->id)
            ->assertJsonMissingPath('data.0.metadata')->assertJsonMissingPath('data.0.actor_id');
        TransitionBooking::audit('admin.booking.cancelled', $own, $owner->id, ['after' => 'cancelled']);
        TransitionBooking::audit('admin.booking.cancelled', $foreign, $otherOwner->id, ['after' => 'cancelled']);
        $this->getJson('/api/customer/activity?type=booking.cancelled')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.booking_id', (string) $own->id);
        $this->getJson('/api/customer/activity?type=booking.rejected')->assertJsonCount(0, 'data');
        $this->getJson('/api/customer/activity?per_page=51')->assertUnprocessable();
    }
}
