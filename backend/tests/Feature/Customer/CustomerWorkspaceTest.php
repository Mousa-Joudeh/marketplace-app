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
        $this->putJson($url, $data)->assertCreated()->assertExactJson(['data' => $data + [
            'type' => 'spaces', 'listing_id' => (string) $space->id, 'available' => true,
            'listing' => ['slug' => $space->slug, 'title' => $space->title],
        ]]);
        $this->putJson($url, $data)->assertOk();
        $this->putJson($url, ['notes' => 'Updated shortlist'])->assertOk()
            ->assertJsonPath('data.notes', 'Updated shortlist')->assertJsonPath('data.sort_order', 2);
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

    public function test_favorite_cards_search_and_sorts_across_types_before_pagination(): void
    {
        [$customer, , $booking] = CustomerBookingAccessTest::reservation();
        $provider = $booking->providerProfile;
        $category = Category::create(['name' => 'Favorite cards', 'slug' => 'favorites-'.Str::ulid(), 'is_active' => true]);
        $fields = fn (string $title) => [
            'category_id' => $category->id, 'slug' => 'favorites-'.Str::ulid(), 'title' => $title, 'status' => 'published',
        ];
        $spaceFields = ['city' => 'Amman', 'address' => 'Fixture', 'capacity' => 3, 'hourly_rate' => 30];
        $space = $provider->spaces()->forceCreate($fields('Alpha %_ studio') + $spaceFields);
        $service = $provider->services()->forceCreate($fields('Bravo XY editing') + [
            'service_kind' => 'editing',
            'location_mode' => 'remote',
            'pricing_unit' => 'fixed',
            'price' => 50,
            'is_addon_only' => false,
        ]);
        $package = $provider->packages()->forceCreate($fields('Charlie %_ bundle') + [
            'price' => 100, 'deliverables' => 'Fixture package',
        ]);
        $hidden = $provider->spaces()->forceCreate($fields('Delta %_ hidden') + $spaceFields);
        $this->actingAs($customer, 'web');
        $url = '/api/customer/favorites';
        $favorites = [
            ['spaces', $space, 2, '2025-01-01 00:00:00'],
            ['services', $service, 0, '2025-01-02 00:00:00'],
            ['packages', $package, 1, '2025-01-03 00:00:00'],
            ['spaces', $hidden, 3, '2025-01-03 00:00:00'],
        ];
        foreach ($favorites as [$type, $listing, $order, $savedAt]) {
            $this->putJson("$url/$type/{$listing->id}", ['sort_order' => $order])->assertCreated();
            $listing->favoriteItems()->where('favorite_id', $customer->favorite->id)->update(['created_at' => $savedAt]);
        }
        $hidden->forceFill(['status' => 'hidden'])->saveOrFail();

        $default = $this->getJson($url)->assertOk()->assertJsonPath('total', 4);
        $cacheControl = $default->headers->get('Cache-Control');
        $this->assertStringContainsString('private', $cacheControl);
        $this->assertStringContainsString('no-store', $cacheControl);
        $this->assertSame(['services', 'packages', 'spaces', 'spaces'], array_column($default->json('data'), 'type'));
        $this->assertSame($default->json('data'), $this->getJson($url.'?sort=custom')->assertOk()->json('data'));
        $default->assertJsonPath('data.3.available', false)->assertJsonPath('data.3.listing', null)
            ->assertJsonPath('data.3.listing_id', (string) $hidden->id);

        foreach (['services', 'packages', 'spaces'] as $index => $type) {
            $publicCard = $this->getJson('/api/marketplace/listings/'.$type.'?category='.$category->slug)
                ->assertOk()->assertJsonCount(1, 'data')->json('data.0');
            $this->assertSame($publicCard, $default->json("data.$index.listing"));
        }

        foreach ([
            'newest' => [$hidden, $package, $service, $space],
            'oldest' => [$space, $service, $package, $hidden],
            'title' => [$space, $service, $package, $hidden],
            '-title' => [$package, $service, $space, $hidden],
        ] as $sort => $expected) {
            $rows = $this->getJson($url.'?sort='.$sort)->assertOk()->assertJsonPath('total', 4)->json('data');
            $this->assertSame(array_map(fn ($listing) => (string) $listing->id, $expected), array_column($rows, 'listing_id'));
            $this->assertSame(array_map(fn ($listing) => $listing->getTable(), $expected), array_column($rows, 'type'));
        }

        $search = $url.'?'.http_build_query(['search' => '%_', 'sort' => '-title', 'per_page' => 1]);
        $first = $this->getJson($search)->assertOk()->assertJsonPath('total', 2)->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.type', 'packages');
        $this->getJson($first->json('next_page_url'))->assertOk()->assertJsonPath('total', 2)
            ->assertJsonPath('data.0.type', 'spaces')->assertJsonPath('next_page_url', null);
        $this->getJson($search.'&type=spaces')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.type', 'spaces');
        $this->getJson($url.'?search=Bravo')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.type', 'services');
        $this->getJson($url.'?search=hidden')->assertOk()->assertJsonPath('total', 0);
        $this->getJson($url.'?sort=invalid&search[]=Alpha&type[]=spaces&page=0&per_page=51')
            ->assertUnprocessable()->assertJsonValidationErrors(['sort', 'search', 'type', 'page', 'per_page']);

        Auth::forgetGuards();
        $this->actingAs(User::factory()->create(['status' => 'active']), 'web')
            ->getJson($search)->assertOk()->assertJsonPath('total', 0);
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