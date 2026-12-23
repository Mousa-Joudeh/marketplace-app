<?php

namespace Tests\Feature\Provider;

use App\Models\Category;
use App\Models\ProviderProfile;
use App\Models\Space;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ProviderCatalogTest extends TestCase
{
    use DatabaseTransactions;

    public function test_category_discovery_requires_an_operational_verified_provider(): void
    {
        $path = '/api/provider/categories';
        $this->getJson($path)->assertUnauthorized();

        foreach (['admin', 'customer'] as $role) {
            Auth::forgetGuards();
            $this->actingAs(User::factory()->create([
                'role' => $role, 'status' => 'active', 'email_verified_at' => now(),
            ]), 'web');
            $this->getJson($path)->assertForbidden();
        }

        [$owner, $profile] = self::provider();
        foreach (['draft', 'pending', 'rejected'] as $status) {
            $profile->forceFill(['approval_status' => $status])->saveOrFail();
            Auth::forgetGuards();
            $this->actingAs($owner->fresh(), 'web');
            $this->getJson($path)->assertForbidden();
        }

        $profile->forceFill(['approval_status' => 'approved', 'provider_type' => null, 'reviewed_at' => null])->saveOrFail();
        $owner->forceFill(['email_verified_at' => null])->saveOrFail();
        Auth::forgetGuards();
        $this->actingAs($owner->fresh(), 'web');
        $this->getJson($path)->assertForbidden();

        $owner->forceFill(['email_verified_at' => now(), 'status' => 'suspended'])->saveOrFail();
        Auth::forgetGuards();
        $this->actingAs($owner->fresh(), 'web');
        $this->getJson($path)->assertForbidden();
    }

    public function test_category_discovery_paginates_active_categories_in_stable_order(): void
    {
        [$owner] = self::provider();
        $this->actingAs($owner, 'web');
        $key = 'category-'.Str::ulid();
        $first = Category::create(['name' => 'First', 'slug' => $key.'-first', 'sort_order' => 4, 'is_active' => true]);
        $second = Category::create(['name' => 'Second', 'slug' => $key.'-second', 'sort_order' => 4, 'is_active' => true]);
        $earlier = Category::create(['name' => 'Earlier', 'slug' => $key.'-earlier', 'sort_order' => 1, 'is_active' => true]);
        Category::create(['name' => 'Inactive', 'slug' => $key.'-inactive', 'sort_order' => 0, 'is_active' => false]);
        Category::create(['name' => 'Deleted', 'slug' => $key.'-deleted', 'sort_order' => 0, 'is_active' => true])->delete();

        $path = '/api/provider/categories?search='.$key.'&per_page=2';
        $page = $this->getJson($path)->assertOk()
            ->assertJsonPath('meta.total', 3)->assertJsonPath('meta.per_page', 2)
            ->assertJsonPath('data', [$earlier->only(['id', 'name']), $first->only(['id', 'name'])]);

        $next = $page->json('links.next');
        $this->assertIsString($next);
        $this->getJson($next)->assertOk()->assertJsonPath('meta.current_page', 2)
            ->assertJsonPath('data', [$second->only(['id', 'name'])]);
        $this->getJson($path.'&page=3')->assertOk()->assertJsonPath('data', []);
        $this->getJson('/api/provider/categories?search='.$key)->assertOk()->assertJsonPath('meta.per_page', 15);
    }

    public function test_category_discovery_searches_literal_characters_and_bounds_query_input(): void
    {
        [$owner] = self::provider();
        $this->actingAs($owner, 'web');
        $key = 'category-'.Str::ulid();
        $literal = $key.'%_\\';
        $category = Category::create(['name' => $literal.' target', 'slug' => $key.'-target', 'is_active' => true]);
        Category::create(['name' => $key.'XX\\ decoy', 'slug' => $key.'-decoy', 'is_active' => true]);
        Category::create(['name' => $key.'%_X decoy', 'slug' => $key.'-other', 'is_active' => true]);

        $path = '/api/provider/categories?';
        $this->getJson($path.http_build_query(['search' => $literal]))->assertOk()
            ->assertJsonPath('data', [$category->only(['id', 'name'])]);
        $this->getJson($path.'search='.Str::ulid())->assertOk()->assertJsonPath('data', [])
            ->assertJsonPath('meta.total', 0);
        $this->getJson($path.'search='.str_repeat('a', 101).'&page=10001&per_page=51&status=active')
            ->assertUnprocessable()->assertJsonValidationErrors(['search', 'page', 'per_page', 'query']);
        $this->getJson($path.'search%5B%5D=a&page=0&per_page=0')
            ->assertUnprocessable()->assertJsonValidationErrors(['search', 'page', 'per_page']);
    }

    public function test_discovered_category_is_rechecked_when_creating_or_updating_catalog_items(): void
    {
        [$owner] = self::provider();
        $this->actingAs($owner, 'web');
        $category = self::category();
        $replacementKey = 'replacement-'.Str::ulid();
        $replacement = Category::create(['name' => $replacementKey, 'slug' => $replacementKey, 'is_active' => true]);
        $space = $this->postJson('/api/provider/spaces', self::spaceFields($category) + ['daily_rate' => '135.750'])
            ->assertCreated()->json('data.id');
        $id = $this->getJson('/api/provider/categories?search='.$replacement->slug)
            ->assertOk()->assertJsonPath('data.0.id', $replacement->id)->json('data.0.id');
        $payload = array_replace(self::spaceFields($category), ['category_id' => $id]) + ['daily_rate' => '135.750'];
        $this->postJson('/api/provider/spaces', $payload)->assertCreated();

        $replacement->update(['is_active' => false]);
        $this->postJson('/api/provider/spaces', $payload)->assertUnprocessable()->assertJsonValidationErrors('category_id');
        $this->patchJson('/api/provider/spaces/'.$space, ['category_id' => $id])
            ->assertUnprocessable()->assertJsonValidationErrors('category_id');
    }

    public function test_daily_space_contract_filters_and_ownership(): void
    {
        [$owner] = self::provider();
        [$foreign, $profile] = self::provider();
        $category = self::category();
        $payload = self::spaceFields($category) + ['daily_rate' => '135.750'];

        $this->getJson('/api/provider/spaces')->assertUnauthorized();
        $this->actingAs($owner, 'web');
        $this->postJson('/api/provider/spaces', $payload + ['status' => 'published'])->assertUnprocessable();
        $this->postJson('/api/provider/spaces', self::spaceFields($category))->assertUnprocessable();
        $id = $this->postJson('/api/provider/spaces', $payload)->assertCreated()
            ->assertJsonPath('data.daily_rate', '135.750')->assertJsonPath('data.hourly_rate', null)
            ->assertJsonPath('data.status', 'draft')->assertJsonPath('data.currency', 'JOD')->json('data.id');
        $this->postJson('/api/provider/spaces', array_replace($payload, ['title' => 'Studio A 100X']))->assertCreated();
        $this->getJson('/api/provider/spaces?search=100%25&per_page=1&sort=title&status=draft&category_id='.$category->id)
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $id);

        Auth::forgetGuards();
        $this->actingAs($foreign, 'web');
        $this->patchJson('/api/provider/spaces/'.$id, ['title' => 'Foreign'])->assertNotFound();
        $this->getJson('/api/provider/spaces')->assertOk()->assertJsonPath('meta.total', 0);
        $foreign->forceFill(['email_verified_at' => null])->saveOrFail();
        $profile->forceFill(['provider_type' => null, 'reviewed_at' => null])->saveOrFail();
        Auth::forgetGuards();
        $this->actingAs($foreign->fresh(), 'web');
        $this->getJson('/api/provider/spaces')->assertForbidden();
    }

    public function test_owned_composition_and_equipment_edits_demote_the_dependency_chain(): void
    {
        [$owner, $profile] = self::provider();
        [, $other] = self::provider();
        $category = self::category();
        $space = self::space($profile, $category);
        $foreign = self::space($other, $category);
        $this->actingAs($owner, 'web');

        $fields = ['title' => 'Synthetic production', 'category_id' => $category->id, 'price' => '50.200',
            'service_kind' => 'production', 'location_mode' => 'onsite', 'pricing_unit' => 'fixed'];
        $this->postJson('/api/provider/services', $fields + ['space_id' => $foreign->id])->assertNotFound();
        $service = $this->postJson('/api/provider/services', $fields + ['space_id' => $space->id])
            ->assertCreated()->json('data.id');
        $equipment = $this->postJson('/api/provider/equipment', [
            'title' => 'Synthetic camera', 'category_id' => $category->id, 'stock_quantity' => 3, 'addon_price' => '12.345',
        ])->assertCreated()->json('data.id');

        $this->putJson('/api/provider/services/'.$service.'/equipment', ['items' => [
            ['id' => $equipment, 'quantity' => 1, 'is_optional' => true],
        ]])->assertOk()->assertJsonPath('data.0.id', $equipment);

        $this->putJson('/api/provider/spaces/'.$space->id.'/equipment', ['items' => [
            ['id' => $equipment, 'quantity' => 1, 'is_optional' => false],
            ['id' => $equipment, 'quantity' => 1, 'is_optional' => true, 'addon_price' => '3.125', 'addon_pricing_unit' => 'per_hour'],
        ]])->assertOk()->assertJsonCount(2, 'data');

        $packageFields = ['title' => 'Synthetic bundle', 'category_id' => $category->id, 'price' => 100, 'deliverables' => 'Production'];
        $this->postJson('/api/provider/packages', $packageFields + ['items' => []])->assertUnprocessable();
        $package = $this->postJson('/api/provider/packages', $packageFields + ['items' => [
            ['type' => 'services', 'id' => $service, 'quantity' => 1, 'is_optional' => false, 'duration_minutes' => 60],
            ['type' => 'equipment', 'id' => $equipment, 'quantity' => 2, 'is_optional' => false],
        ]])->assertCreated()->assertJsonPath('data.items.0.duration_minutes', 60)->json('data.id');

        $profile->spaces()->whereKey($space->id)->update(['status' => 'published']);
        $profile->services()->whereKey($service)->update(['status' => 'published']);
        $profile->packages()->whereKey($package)->update(['status' => 'published']);
        $this->deleteJson('/api/provider/equipment/'.$equipment)->assertConflict();
        $this->patchJson('/api/provider/equipment/'.$equipment, ['title' => 'Adjusted synthetic camera'])->assertOk();

        $this->assertSame('draft', $space->fresh()->status);
        $this->assertSame('draft', $profile->services()->findOrFail($service)->status);
        $this->assertSame('draft', $profile->packages()->findOrFail($package)->status);
        $this->assertDatabaseHas('marketplace_activity_events', ['event_type' => 'provider.catalog.demoted', 'subject_type' => 'packages', 'subject_id' => $package]);
        $this->putJson('/api/provider/packages/'.$package.'/items', ['items' => [
            ['type' => 'spaces', 'id' => $foreign->id, 'quantity' => 1, 'is_optional' => false],
        ]])->assertNotFound();
        $this->assertSame(2, $profile->packages()->findOrFail($package)->items()->count());

        $component = ['type' => 'equipment', 'id' => $equipment, 'quantity' => 1];
        $required = $component + ['is_optional' => false];
        $itemsPath = '/api/provider/packages/'.$package.'/items';
        $this->putJson($itemsPath, ['items' => [$required, $required]])
            ->assertUnprocessable()->assertJsonValidationErrors('items.1.id');
        $this->putJson($itemsPath, ['items' => [$required, $component + ['is_optional' => true]]])
            ->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_archival_retains_booking_references(): void
    {
        [$owner, $profile] = self::provider();
        $space = self::space($profile, self::category());
        $rule = $profile->availabilities()->forceCreate(['kind' => 'weekly_open', 'space_id' => $space->id,
            'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '10:00']);
        $general = $profile->availabilities()->forceCreate(['kind' => 'weekly_open',
            'day_of_week' => 2, 'start_time' => '09:00', 'end_time' => '10:00']);
        $booking = ProviderAvailabilityTest::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $this->actingAs($owner, 'web');
        $this->deleteJson('/api/provider/spaces/'.$space->id)->assertConflict();
        $booking->forceFill(['status' => 'completed'])->saveOrFail();
        $this->deleteJson('/api/provider/spaces/'.$space->id)->assertNoContent();
        $this->assertSoftDeleted($space);
        $this->assertFalse($rule->fresh()->is_active);
        $this->assertTrue($general->fresh()->is_active);
        $this->assertSame($space->id, $booking->items()->firstOrFail()->space_id);
    }

    public static function provider(): array
    {
        $owner = User::factory()->create(['role' => 'provider', 'status' => 'active', 'email_verified_at' => now()]);
        $profile = $owner->providerProfile()->forceCreate([
            'display_name' => 'Synthetic M2 studio', 'city' => 'Amman', 'slug' => 'm2-'.Str::ulid(),
            'approval_status' => 'approved', 'provider_type' => 'individual',
        ]);

        return [$owner, $profile];
    }

    public static function category(): Category
    {
        return Category::create(['name' => 'Synthetic M2', 'slug' => 'm2-'.Str::ulid(), 'is_active' => true]);
    }

    public static function spaceFields(Category $category): array
    {
        return ['category_id' => $category->id, 'title' => 'Studio A 100%', 'address' => 'Synthetic address', 'city' => 'Amman', 'capacity' => 4];
    }

    public static function space(ProviderProfile $profile, Category $category): Space
    {
        return $profile->spaces()->forceCreate(self::spaceFields($category) + [
            'slug' => 'm2-'.Str::ulid(), 'hourly_rate' => '25.000', 'daily_rate' => '150.000', 'status' => 'draft',
        ]);
    }
}
