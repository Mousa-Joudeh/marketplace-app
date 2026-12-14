<?php

namespace Tests\Feature\Provider;

use App\Models\Category;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ProviderProfileTest extends TestCase
{
    use DatabaseTransactions;

    private const PROFILE = '/api/provider/profile';

    public function test_owner_receives_completion_and_only_public_fields_are_writable(): void
    {
        [$owner, $profile] = $this->provider([
            'legal_name' => 'Synthetic private identity',
            'public_address' => 'Private street',
            'instagram_url' => 'https://instagram.com/private-handle',
        ]);
        $this->getJson(self::PROFILE)->assertUnauthorized();
        $this->actingAs($owner, 'web');
        $this->getJson(self::PROFILE)->assertOk()->assertJsonPath('data.completion', [
            'completed' => 2, 'total' => 4, 'percent' => 50, 'missing_fields' => ['tagline', 'bio'],
        ])->assertJsonMissingPath('data.legal_name')->assertJsonMissingPath('data.public_address')
            ->assertJsonMissingPath('data.instagram_url')->assertJsonMissingPath('data.type')
            ->assertJsonMissingPath('data.listing_counts')->assertJsonMissingPath('data.rating');
        $this->patchJson(self::PROFILE, ['tagline' => 'Production and studio hire', 'bio' => 'A space for local creators.', 'district' => 'Abdali'])
            ->assertOk()->assertJsonPath('data.completion.percent', 100)->assertJsonPath('data.district', 'Abdali');
        $this->patchJson(self::PROFILE, ['bio' => null])->assertOk()->assertJsonPath('data.completion.percent', 75);
        $this->patchJson(self::PROFILE, ['legal_name' => 'Changed', 'user_id' => 1, 'slug' => 'replacement'])
            ->assertUnprocessable()->assertJsonValidationErrors('request');

        foreach (['mail@example.test', '+962 (79) 123-4567', 'example.dev', '@social', 'person [at] mail [dot] net'] as $text) {
            $this->patchJson(self::PROFILE, ['bio' => $text])->assertUnprocessable()->assertJsonValidationErrors('bio');
        }
        $this->patchJson(self::PROFILE, ['display_name' => ''])->assertUnprocessable()->assertJsonValidationErrors('display_name');
        $this->assertSame('Synthetic private identity', $profile->fresh()->legal_name);

        $profile->forceFill(['bio' => 'Email legacy@example.test'])->saveOrFail();
        Auth::forgetGuards();
        $this->getJson('/api/providers/'.$profile->slug)->assertOk()->assertExactJson(['data' => [
            'id' => (string) $profile->id, 'slug' => $profile->slug,
            'display_name' => 'Synthetic Studio', 'city' => 'Amman', 'district' => 'Abdali',
            'tagline' => 'Production and studio hire', 'bio' => null, 'categories' => [], 'categories_has_more' => false,
            'type' => 'creative', 'listing_counts' => ['spaces' => 0, 'services' => 0, 'packages' => 0],
            'rating' => ['average' => null, 'count' => 0],
        ]]);
    }

    public function test_categories_are_derived_deduplicated_bounded_and_exclude_ineligible_catalog(): void
    {
        [, $profile] = $this->provider();
        [, $another] = $this->provider();
        $shared = $this->category('Alpha');
        $package = $this->category('Beta');
        $hidden = $this->category('Hidden');
        $disabled = $this->category('Disabled', false);
        $deleted = $this->category('Deleted');
        $foreign = $this->category('Foreign');
        $removedTaxonomy = $this->category('Removed taxonomy');

        $this->space($profile, $shared);
        $profile->services()->forceCreate([
            'category_id' => $shared->id, 'slug' => (string) Str::ulid(), 'title' => 'Synthetic service',
            'service_kind' => 'production', 'location_mode' => 'onsite', 'pricing_unit' => 'fixed',
            'price' => 5, 'is_addon_only' => false, 'status' => 'published',
        ]);
        $profile->packages()->forceCreate([
            'category_id' => $package->id, 'slug' => (string) Str::ulid(), 'title' => 'Synthetic package',
            'deliverables' => 'Studio time', 'price' => 10, 'status' => 'published',
        ]);
        $this->space($profile, $hidden, 'hidden');
        $this->space($profile, $disabled);
        $this->space($profile, $deleted)->delete();
        $this->space($profile, $removedTaxonomy);
        $removedTaxonomy->delete();
        $this->space($another, $foreign);

        $url = '/api/providers/'.$profile->slug;
        $this->getJson($url)->assertOk()->assertJsonCount(2, 'data.categories')
            ->assertJsonPath('data.categories.0.name', 'Alpha')->assertJsonPath('data.categories.1.name', 'Beta')
            ->assertJsonPath('data.categories_has_more', false)
            ->assertJsonPath('data.listing_counts', ['spaces' => 1, 'services' => 1, 'packages' => 1]);

        foreach (range(1, 49) as $number) {
            $this->space($profile, $this->category(sprintf('Category %02d', $number)));
        }
        $this->getJson($url)->assertOk()->assertJsonCount(50, 'data.categories')
            ->assertJsonPath('data.categories.49.name', 'Category 48')->assertJsonPath('data.categories_has_more', true);
    }

    public function test_visibility_requires_eligibility_and_preserves_legacy_grandfathering(): void
    {
        [$owner, $profile] = $this->provider([], ['email_verified_at' => null]);
        $url = '/api/providers/'.$profile->slug;
        $this->getJson($url)->assertNotFound();
        $this->actingAs($owner, 'web')->getJson(self::PROFILE)->assertForbidden();

        $this->space($profile, $this->category('Unmanaged'))->forceFill(['provider_managed' => false])->saveOrFail();
        $this->space($profile, $this->category('Managed'))->forceFill(['provider_managed' => true])->saveOrFail();
        $profile->forceFill(['provider_type' => null])->saveOrFail();
        $this->getJson($url)->assertOk()->assertJsonStructure(['data' => ['type']])->assertJsonPath('data.type', null)
            ->assertJsonPath('data.listing_counts.spaces', 1)->assertJsonCount(1, 'data.categories')
            ->assertJsonPath('data.categories.0.name', 'Unmanaged');
        $profile->forceFill(['reviewed_at' => now()])->saveOrFail();
        $this->getJson($url)->assertNotFound();
        $owner->markEmailAsVerified();
        $this->getJson($url)->assertOk();
        $owner->forceFill(['status' => 'suspended'])->saveOrFail();
        $this->getJson($url)->assertNotFound();
        $owner->forceFill(['status' => 'active'])->saveOrFail();
        $profile->delete();
        $this->getJson($url)->assertNotFound();
    }

    private function provider(array $profile = [], array $account = []): array
    {
        $user = User::factory()->create($account + ['role' => 'provider', 'status' => 'active', 'email_verified_at' => now()]);
        $profile = $user->providerProfile()->forceCreate($profile + [
            'display_name' => 'Synthetic Studio', 'city' => 'Amman', 'slug' => 'm14-'.Str::ulid(),
            'approval_status' => 'approved', 'provider_type' => 'individual',
        ]);

        return [$user, $profile];
    }

    private function category(string $name, bool $active = true): Category
    {
        return Category::create(['name' => $name, 'slug' => (string) Str::ulid(), 'is_active' => $active]);
    }

    private function space(ProviderProfile $profile, Category $category, string $status = 'published')
    {
        return $profile->spaces()->forceCreate([
            'category_id' => $category->id, 'title' => 'Synthetic space', 'slug' => (string) Str::ulid(),
            'hourly_rate' => 20, 'status' => $status, 'address' => 'Fixture address', 'city' => 'Amman', 'capacity' => 10,
        ]);
    }
}
