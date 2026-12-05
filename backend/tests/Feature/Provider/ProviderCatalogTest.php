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
    }

    public function test_archival_retains_booking_references(): void
    {
        [$owner, $profile] = self::provider();
        $space = self::space($profile, self::category());
        $booking = ProviderAvailabilityTest::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $this->actingAs($owner, 'web');
        $this->deleteJson('/api/provider/spaces/'.$space->id)->assertConflict();
        $booking->forceFill(['status' => 'completed'])->saveOrFail();
        $this->deleteJson('/api/provider/spaces/'.$space->id)->assertNoContent();
        $this->assertSoftDeleted($space);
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
