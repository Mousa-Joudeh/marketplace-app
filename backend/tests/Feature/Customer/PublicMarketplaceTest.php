<?php

namespace Tests\Feature\Customer;

use App\Models\Category;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

final class PublicMarketplaceTest extends TestCase
{
    use DatabaseTransactions;

    public function test_search_detail_and_media_apply_the_same_eligibility(): void
    {
        $category = Category::create(['name' => 'Synthetic public category', 'slug' => 'm1-'.Str::ulid(), 'is_active' => true]);
        $owner = User::factory()->create(['role' => 'provider']);
        $provider = $owner->providerProfile()->forceCreate([
            'display_name' => 'Synthetic public studio', 'slug' => 'm1-'.Str::ulid(),
            'city' => 'Amman', 'provider_type' => 'individual', 'approval_status' => 'approved',
        ]);
        $fields = [
            'category_id' => $category->id, 'title' => 'Synthetic 100% studio',
            'hourly_rate' => '25.000', 'address' => 'Fixture', 'city' => 'Amman',
            'capacity' => 4, 'check_in_instructions' => 'Internal fixture', 'provider_managed' => true,
        ];
        $published = $provider->spaces()->forceCreate($fields + ['slug' => 'm1-'.Str::ulid(), 'status' => 'published']);
        $published->forceFill(['translations' => ['ar' => ['title' => 'استوديو تجريبي']]])->saveOrFail();
        $hidden = $provider->spaces()->forceCreate($fields + ['slug' => 'm1-'.Str::ulid(), 'status' => 'hidden']);
        $url = '/api/marketplace/listings/spaces';
        $filter = '?'.http_build_query(['search' => '100%', 'category' => $category->slug, 'sort' => 'title']);

        $this->getJson($url.'?'.http_build_query(['lang' => 'ar', 'search' => 'تجريبي']))->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'استوديو تجريبي');
        $this->getJson($url.$filter)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.slug', $published->slug)->assertJsonMissingPath('data.0.details.check_in_instructions');
        $this->getJson('/api/marketplace/listings?category='.$category->slug)->assertOk()
            ->assertJsonPath('data.spaces.data.0.slug', $published->slug);
        $this->getJson($url.'/'.$hidden->slug)->assertNotFound();
        $this->getJson($url.'?per_page=51')->assertUnprocessable();
        $this->getJson($url.'?sort=invalid')->assertUnprocessable();
        $this->getJson('/api/marketplace/providers?type=creative&search='.$provider->slug)->assertOk()
            ->assertJsonPath('data.0.slug', $provider->slug);
        $this->getJson('/api/marketplace/providers?type=company&search='.$provider->slug)->assertOk()->assertJsonCount(0, 'data');

        Storage::fake('provider-catalog');
        $key = 'provider-catalog/v1/'.$provider->id.'/'.strtolower((string) Str::ulid()).'.png';
        Storage::disk('provider-catalog')->put($key, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD14AAAAASUVORK5CYII='));
        $image = $published->catalogImages()->forceCreate(['storage_key' => $key, 'sort_order' => 0, 'is_cover' => true]);
        $this->get($url.'/'.$published->slug.'/images/'.$image->id)->assertOk()->assertHeader('Content-Type', 'image/png');
        $owner->forceFill(['status' => 'suspended'])->saveOrFail();
        $this->getJson($url.$filter)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url.'/'.$published->slug)->assertNotFound();
        $this->get($url.'/'.$published->slug.'/images/'.$image->id)->assertNotFound();
    }
}
