<?php

namespace Tests\Feature\Customer;

use App\Models\Booking;
use App\Models\BookingItem;
use App\Models\Category;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

final class PublicMarketplaceTest extends TestCase
{
    use DatabaseTransactions;

    public function test_provider_directory_filters_and_counts_only_eligible_public_listings(): void
    {
        $tag = 'Directory '.Str::ulid();
        $specialty = $this->category(['name' => $tag.' Retouching', 'translations' => ['ar' => ['name' => 'تنقيح '.$tag]]]);
        $other = $this->category(['name' => $tag.' Recording']);
        $private = $this->category();
        $inactive = $this->category(['is_active' => false]);
        $creative = $this->provider();
        $company = $this->provider('business');
        $creative->forceFill(['tagline' => $tag, 'display_name' => 'A Creative'])->save();
        $company->forceFill(['tagline' => $tag, 'display_name' => 'Z Company'])->save();
        $suspended = $this->provider();
        $suspended->forceFill(['tagline' => $tag])->save();
        $suspended->user()->firstOrFail()->forceFill(['status' => 'suspended'])->save();
        $deleted = $this->provider();
        $deleted->forceFill(['tagline' => $tag])->save();
        $deleted->delete();
        $this->space($creative, $specialty);
        $this->service($creative, $specialty);
        $this->package($creative, $other);
        $this->package($company, $specialty);
        $this->space($creative, $private, ['status' => 'hidden']);
        $this->service($creative, $private)->delete();
        $this->package($creative, $inactive);

        $url = '/api/marketplace/providers?search='.urlencode($tag);
        $this->getJson($url.'&city=Amman&sort=-name&per_page=1')->assertOk()
            ->assertJsonPath('total', 2)->assertJsonPath('last_page', 2)->assertJsonPath('data.0.type', 'company');
        $this->getJson($url.'&city=Amman&sort=-name&per_page=1&page=2')->assertOk()
            ->assertJsonPath('data.0.slug', $creative->slug)->assertJsonPath('data.0.type', 'creative');
        $this->getJson($url.'&category='.$specialty->slug.'&listing_type=packages')->assertOk()
            ->assertJsonPath('total', 1)->assertJsonPath('data.0.slug', $company->slug);
        $this->getJson($url.'&category='.$specialty->slug.'&listing_type=services&type=creative')->assertOk()
            ->assertJsonPath('total', 1)->assertJsonPath('data.0.listing_counts', ['spaces' => 1, 'services' => 1, 'packages' => 1])
            ->assertJsonPath('data.0.specializations', [['slug' => $other->slug, 'name' => $other->name], ['slug' => $specialty->slug, 'name' => $specialty->name]]);
        $this->getJson('/api/providers/'.$company->slug)->assertOk()->assertJsonPath('data.type', 'company')
            ->assertJsonPath('data.listing_counts', ['spaces' => 0, 'services' => 0, 'packages' => 1]);
        $this->getJson('/api/marketplace/providers?lang=ar&search='.urlencode('تنقيح '.$tag))->assertOk()->assertJsonPath('total', 2);
        foreach ([$private, $inactive] as $excluded) {
            $this->getJson($url.'&category='.$excluded->slug)->assertOk()->assertJsonPath('total', 0);
            $this->getJson('/api/marketplace/providers?search='.urlencode($excluded->name))->assertOk()->assertJsonPath('total', 0);
        }
        $this->getJson('/api/marketplace/providers?listing_type=equipment&min_rating=6&sort=unknown')->assertUnprocessable()
            ->assertJsonValidationErrors(['listing_type', 'min_rating', 'sort']);
    }

    public function test_provider_directory_rating_filters_and_sorts_match_published_provider_reviews(): void
    {
        [$customer, , $booking] = CustomerBookingAccessTest::reservation('completed');
        $high = $booking->providerProfile;
        $many = $this->provider('business');
        $unrated = $this->provider();
        $tag = 'Ratings '.Str::ulid();
        foreach ([$high, $many, $unrated] as $provider) {
            $provider->forceFill(['tagline' => $tag])->save();
        }
        $booking->review()->forceCreate(['rating' => 5, 'status' => 'published']);
        foreach ([[$high, 1, 'hidden'], [$high, 1, 'published'], [$many, 4, 'published'], [$many, 3, 'published']] as $index => [$provider, $rating, $status]) {
            $review = $customer->bookings()->forceCreate([
                'provider_profile_id' => $provider->id, 'reference' => 'CT-'.Str::ulid(),
            ] + $booking->only(['status', 'total_amount', 'subtotal_amount', 'currency', 'agreed_scope']))
                ->review()->forceCreate(['rating' => $rating, 'status' => $status]);
            if ($index === 1) {
                $review->delete();
            }
        }

        $url = '/api/marketplace/providers?search='.urlencode($tag);
        $buckets = fn (array $counts) => array_map(fn (int $rating) => ['rating' => $rating, 'count' => $counts[$rating] ?? 0], range(1, 5));
        $summary = $this->getJson('/api/marketplace/providers/'.$high->slug.'/reviews')->assertOk()
            ->assertJsonPath('summary.count', 1)->assertJsonPath('summary.average', 5)
            ->assertJsonPath('summary.distribution', $buckets([5 => 1]))->json('summary');
        $this->getJson('/api/providers/'.$many->slug)->assertOk()
            ->assertJsonPath('data.rating', ['average' => 3.5, 'count' => 2]);
        $reviews = '/api/marketplace/providers/'.$many->slug.'/reviews?rating=4&per_page=1';
        $filteredSummary = ['count' => 2, 'average' => 3.5, 'distribution' => $buckets([3 => 1, 4 => 1])];
        $this->getJson($reviews)->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.rating', 4)
            ->assertJsonPath('summary', $filteredSummary);
        $this->getJson($reviews.'&page=2')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data', [])
            ->assertJsonPath('summary', $filteredSummary);
        $this->getJson('/api/marketplace/providers/'.$unrated->slug.'/reviews')->assertOk()->assertJsonPath('total', 0)
            ->assertJsonPath('summary', ['count' => 0, 'average' => null, 'distribution' => $buckets([])]);
        $this->getJson($url.'&min_rating=3.5&sort=-rating&per_page=1')->assertOk()
            ->assertJsonPath('total', 2)->assertJsonPath('data.0.slug', $high->slug)
            ->assertJsonPath('data.0.rating.average', $summary['average'])->assertJsonPath('data.0.rating.count', $summary['count']);
        $this->getJson($url.'&min_rating=3.5&sort=-rating&per_page=1&page=2')->assertOk()
            ->assertJsonPath('data.0.slug', $many->slug)->assertJsonPath('data.0.rating', ['average' => 3.5, 'count' => 2]);
        $this->getJson($url.'&sort=rating')->assertOk()->assertJsonPath('data.0.slug', $many->slug)
            ->assertJsonPath('data.1.slug', $high->slug)->assertJsonPath('data.2.slug', $unrated->slug)
            ->assertJsonPath('data.2.rating', ['average' => null, 'count' => 0]);
        $this->getJson($url.'&sort=-review_count')->assertOk()->assertJsonPath('data.0.slug', $many->slug)
            ->assertJsonPath('data.1.slug', $high->slug)->assertJsonPath('data.2.slug', $unrated->slug);
    }

    public function test_provider_directory_portfolio_previews_are_public_bounded_and_loaded_in_bulk(): void
    {
        Storage::fake('provider-portfolio');
        $provider = $this->provider();
        $other = $this->provider('business');
        $tag = 'Portfolio '.Str::ulid();
        $provider->forceFill(['tagline' => $tag, 'logo_path' => 'private-logo.png', 'cover_path' => 'private-cover.png'])->save();
        $other->forceFill(['tagline' => $tag])->save();
        $owner = $provider->user()->firstOrFail();
        $owner->forceFill(['avatar_path' => 'private-avatar.png'])->save();
        $this->actingAs($owner, 'web');
        $image = $this->post('/api/provider/profile/portfolio', [
            'title' => 'Published image', 'media_type' => 'image', 'is_featured' => true,
            'image' => UploadedFile::fake()->image('fixture.png', 4, 4),
        ], ['Accept' => 'application/json'])->assertCreated()->json('data');
        foreach ([['Ordinary', false, 0], ['Featured video', true, 2], ['Extra', false, 3]] as [$title, $featured, $order]) {
            $this->postJson('/api/provider/profile/portfolio', [
                'title' => $title, 'media_type' => 'video', 'is_featured' => $featured, 'sort_order' => $order,
                'video_url' => 'https://youtu.be/AbC_de-F012',
            ])->assertCreated();
        }
        Auth::forgetGuards();
        $video = ['media_type' => 'video', 'is_featured' => true, 'sort_order' => -5];
        $provider->portfolioItems()->forceCreate($video + ['title' => 'Legacy item', 'media_reference' => 'https://vimeo.com/12345678']);
        $provider->portfolioItems()->forceCreate($video + ['title' => 'Invalid item', 'media_reference' => 'm1-video:https://example.com/private']);
        $provider->portfolioItems()->forceCreate($video + ['title' => 'Removed item', 'media_reference' => 'm1-video:https://vimeo.com/12345678'])->delete();
        $provider->portfolioItems()->forceCreate($video + ['title' => 'Linked item', 'media_reference' => 'm1-video:https://vimeo.com/12345678',
            'space_id' => $this->space($provider, $this->category(), ['status' => 'hidden'])->id]);
        $foreignKey = 'm1-portfolio/'.$other->id.'/'.strtolower((string) Str::ulid()).'.png';
        $provider->portfolioItems()->forceCreate(['title' => 'Foreign image', 'media_type' => 'image', 'media_reference' => $foreignKey,
            'is_featured' => true, 'sort_order' => -5]);

        $url = '/api/marketplace/providers?search='.urlencode($tag);
        DB::enableQueryLog();
        try {
            DB::flushQueryLog();
            $this->getJson($url.'&per_page=1')->assertOk();
            $single = count(DB::getQueryLog());
            DB::flushQueryLog();
            $response = $this->getJson($url.'&per_page=2')->assertOk();
            $this->assertCount($single, DB::getQueryLog());
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
        $response->assertJsonCount(3, 'data.0.portfolio_preview')->assertJsonPath('data.1.portfolio_preview', [])
            ->assertJsonPath('data.0.portfolio_preview.0.media_url', $image['media_url'])
            ->assertJsonPath('data.0.portfolio_preview.1.media_url', 'https://www.youtube.com/watch?v=AbC_de-F012')
            ->assertJsonPath('data.0.portfolio_preview.2.title', 'Ordinary');
        foreach (['Legacy item', 'Invalid item', 'Removed item', 'Linked item', 'Foreign image', 'private-avatar.png', 'private-logo.png', 'private-cover.png', 'm1-portfolio/', 'media_reference'] as $private) {
            $response->assertDontSee($private);
        }
        $this->get($image['media_url'])->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
    }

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

    public function test_space_price_and_viewport_filters_are_applied_before_pagination(): void
    {
        $category = $this->category();
        $provider = $this->provider();
        $fields = ['capacity' => 8, 'amenities' => ['Wi-Fi', 'Parking'], 'latitude' => '31.950000', 'longitude' => '35.930000'];
        $first = $this->space($provider, $category, $fields + ['hourly_rate' => '20.001', 'daily_rate' => '100']);
        $second = $this->space($provider, $category, $fields + ['hourly_rate' => '20.001', 'daily_rate' => '75']);
        $this->space($provider, $category, array_replace($fields, ['amenities' => ['wifi', 'Parking']]));
        $this->space($provider, $category, array_replace($fields, ['capacity' => 7]));
        $this->space($provider, $category, array_replace($fields, ['longitude' => null]));
        $this->space($provider, $category, $fields + ['hourly_rate' => null, 'daily_rate' => '60']);
        $this->space($provider, $category, $fields + ['status' => 'hidden']);
        $this->space($provider, $category, array_replace($fields, ['longitude' => '178', 'hourly_rate' => '20.001']));
        $this->space($provider, $category, array_replace($fields, ['longitude' => '-178', 'hourly_rate' => '20.001']));
        $url = '/api/marketplace/listings/spaces';
        $filters = [
            'category' => $category->slug, 'min_capacity' => 8, 'amenities' => ['Wi-Fi', 'Parking'],
            'price_unit' => 'hourly', 'min_price' => '20.001', 'max_price' => '25', 'sort' => 'price', 'per_page' => 1,
            'bounds' => ['south' => 31, 'west' => 35, 'north' => 32, 'east' => 36],
        ];
        $page = $this->getJson($url.'?'.http_build_query($filters))->assertOk()
            ->assertJsonPath('data.0.slug', $first->slug)->assertJsonPath('meta.total', 2)->assertJsonPath('meta.last_page', 2);
        $this->getJson($page->json('links.next'))->assertOk()
            ->assertJsonPath('data.0.slug', $second->slug)->assertJsonPath('meta.total', 2);
        $this->getJson($url.'?'.http_build_query(array_replace($filters, [
            'price_unit' => 'daily', 'min_price' => 75, 'max_price' => 100,
        ])))->assertOk()->assertJsonPath('data.0.slug', $second->slug)->assertJsonPath('meta.total', 2);
        $this->getJson($url.'?'.http_build_query(array_replace($filters, [
            'bounds' => ['south' => 31, 'west' => 170, 'north' => 32, 'east' => -170],
        ])))->assertOk()->assertJsonPath('meta.total', 2);
        $this->getJson($url.'?'.http_build_query(array_replace($filters, [
            'bounds' => ['south' => 31, 'west' => -180, 'north' => 32, 'east' => 180],
        ])))->assertOk()->assertJsonPath('meta.total', 4);
    }

    public function test_typed_filters_and_incompatible_combinations_are_rejected(): void
    {
        $base = '/api/marketplace/listings';
        foreach ([
            ['/spaces?sort=-price', 'price_unit'],
            ['/spaces?price_unit=daily', 'price_unit'],
            ['/services?min_price=10', 'pricing_unit'],
            ['/packages?min_price=20&max_price=10', 'max_price'],
            ['/packages?price_unit=hourly', 'query'],
            ['/packages?min_capacity=10', 'query'],
            ['/spaces?location_mode=remote', 'query'],
            ['/services?pricing_unit=session', 'pricing_unit'],
            ['/services?provider_type=individual', 'provider_type'],
            ['/spaces?bounds[south]=20', 'bounds.north'],
            ['/spaces?bounds[south]=20&bounds[north]=30&bounds[west]=35&bounds[east]=35', 'bounds'],
            ['/spaces?bounds[south]=20&bounds[north]=30&bounds[west]=180.000000&bounds[east]=-180', 'bounds'],
            ['/spaces?amenities[term]=Wi-Fi', 'amenities'],
            ['/spaces?image_limit=11', 'image_limit'],
            ['/spaces?min_rating=5.01', 'min_rating'],
            ['?equipment_category=lighting', 'query'],
            ['?sort=rating', 'sort'],
        ] as [$path, $field]) {
            $this->getJson($base.$path)->assertUnprocessable()->assertJsonValidationErrors($field);
        }
    }

    public function test_service_filters_use_the_stored_delivery_unit_and_public_provider_type(): void
    {
        $category = $this->category();
        $company = $this->provider('business');
        $creative = $this->provider();
        $fixed = $this->service($company, $category, ['price' => '50.125']);
        $this->service($company, $category, ['price' => '30', 'pricing_unit' => 'hourly']);
        $this->service($company, $category, ['price' => '40', 'location_mode' => 'onsite']);
        $this->service($creative, $category, ['price' => '45']);

        $this->getJson('/api/marketplace/listings/services?'.http_build_query([
            'category' => $category->slug, 'provider_type' => 'company', 'location_mode' => 'remote',
            'pricing_unit' => 'fixed', 'max_price' => '51', 'sort' => '-price',
        ]))->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.slug', $fixed->slug)
            ->assertJsonPath('data.0.pricing.price', '50.125');
    }

    public function test_requested_images_are_bounded_per_listing_and_skip_disallowed_keys(): void
    {
        $category = $this->category();
        $owner = $this->provider();
        $foreign = $this->provider();
        $first = $this->space($owner, $category);
        $second = $this->space($foreign, $category);
        $key = fn (ProviderProfile $provider) => 'provider-catalog/v1/'.$provider->id.'/'.strtolower((string) Str::ulid()).'.png';
        $first->catalogImages()->forceCreate(['storage_key' => $key($foreign), 'is_cover' => true, 'sort_order' => 0, 'caption' => 'Other provider']);
        $first->catalogImages()->forceCreate(['storage_key' => strtoupper($key($owner)), 'is_cover' => true, 'sort_order' => 1, 'caption' => 'Invalid format']);
        foreach ([$first, $second] as $space) {
            foreach (range(0, 10) as $position) {
                $space->catalogImages()->forceCreate([
                    'storage_key' => $key($space->providerProfile), 'is_cover' => $position === 3,
                    'sort_order' => $position + 2, 'caption' => 'Image '.$position,
                ]);
            }
        }
        $url = '/api/marketplace/listings/spaces?category='.$category->slug.'&sort=title';
        $default = $this->getJson($url)->assertOk()->assertJsonPath('meta.per_page', 15)->json('data');
        $withImages = $this->getJson($url.'&image_limit=10')->assertOk()->json('data');
        $this->assertCount(2, $withImages);
        foreach ($withImages as $index => $row) {
            $this->assertLessThanOrEqual(1, count($default[$index]['images']));
            $this->assertCount(10, $row['images']);
            $this->assertSame('Image 3', $row['images'][0]['caption']);
            $this->assertSame('Image 0', $row['images'][1]['caption']);
        }
        $this->getJson('/api/marketplace/listings?category='.$category->slug.'&image_limit=2')
            ->assertOk()->assertJsonPath('data.spaces.meta.per_page', 6)->assertJsonCount(2, 'data.spaces.data.0.images');
    }

    public function test_package_search_components_and_equipment_filters_share_public_visibility(): void
    {
        $category = $this->category(['translations' => ['ar' => ['name' => 'مناسبة فريدة']]]);
        $lighting = $this->category();
        $concealed = $this->category();
        $provider = $this->provider();
        $public = $this->space($provider, $category, ['title' => 'Public studio']);
        $hidden = $this->space($provider, $category, ['status' => 'hidden', 'title' => 'Hidden studio']);
        $deleted = $this->space($provider, $category, ['title' => 'Deleted studio']);
        $deleted->delete();
        $foreign = $this->space($this->provider(), $category, ['title' => 'Cross-owner studio']);
        $draft = $this->service($provider, $category, ['status' => 'draft', 'title' => 'Draft service']);
        $optional = $this->service($provider, $category, ['title' => 'Optional public service']);
        $service = $this->service($provider, $category);
        $lamp = $provider->equipment()->forceCreate([
            'category_id' => $lighting->id, 'title' => 'Public lamp', 'status' => 'published',
            'stock_quantity' => 4, 'addon_price' => 0, 'inventory_code' => 'private inventory code',
        ]);
        $camera = $provider->equipment()->forceCreate([
            'category_id' => $concealed->id, 'title' => 'Draft camera', 'status' => 'draft', 'stock_quantity' => 1, 'addon_price' => 0,
        ]);
        $package = $this->package($provider, $category, ['price' => '125']);
        $this->package($provider, $category, ['price' => '500']);
        foreach ([
            ['space_id' => $public->id], ['space_id' => $hidden->id], ['space_id' => $deleted->id],
            ['space_id' => $foreign->id], ['service_id' => $draft->id], ['service_id' => $optional->id, 'is_optional' => true],
            ['equipment_id' => $lamp->id, 'quantity' => 2], ['equipment_id' => $camera->id],
            ['space_id' => $public->id, 'equipment_id' => $lamp->id],
        ] as $target) {
            $package->items()->forceCreate($target + ['quantity' => 1, 'is_optional' => false, 'notes' => 'Internal component note']);
        }
        $public->spaceEquipment()->forceCreate(['equipment_id' => $lamp->id, 'quantity' => 2, 'is_optional' => false]);
        $public->spaceEquipment()->forceCreate(['equipment_id' => $camera->id, 'quantity' => 1, 'is_optional' => false]);
        $optional->serviceEquipment()->forceCreate(['equipment_id' => $lamp->id, 'quantity' => 1, 'is_optional' => true]);
        $service->serviceEquipment()->forceCreate(['equipment_id' => $lamp->id, 'quantity' => 1, 'is_optional' => false]);
        $url = '/api/marketplace/listings/packages';
        $summary = ['spaces' => 1, 'services' => 0, 'equipment' => 1];

        $this->getJson($url.'?'.http_build_query([
            'search' => 'مناسبة فريدة', 'lang' => 'ar', 'max_price' => 150, 'sort' => 'price',
            'included_space' => $public->slug, 'equipment_category' => $lighting->slug,
        ]))->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.slug', $package->slug)
            ->assertJsonPath('data.0.component_summary', $summary)->assertJsonMissingPath('data.0.components');
        $this->getJson($url.'/'.$package->slug)->assertOk()->assertJsonPath('data.component_summary', $summary)
            ->assertJsonCount(3, 'data.components')->assertJsonPath('data.components.0.title', $public->title)
            ->assertJsonPath('data.components.1.optional', true)->assertJsonPath('data.components.2.quantity', 2)
            ->assertDontSee('Internal component note')->assertDontSee('private inventory code')
            ->assertDontSee('Hidden studio')->assertDontSee('Deleted studio')->assertDontSee('Cross-owner studio')
            ->assertDontSee('Draft service')->assertDontSee('Draft camera');
        foreach ([
            'included_space='.$hidden->slug, 'included_space='.$deleted->slug, 'included_space='.$foreign->slug,
            'included_service='.$draft->slug, 'included_service='.$optional->slug, 'equipment_category='.$concealed->slug,
        ] as $filter) {
            $this->getJson($url.'?category='.$category->slug.'&'.$filter)->assertOk()->assertJsonPath('meta.total', 0);
        }
        $this->getJson('/api/marketplace/listings/spaces?equipment_category='.$lighting->slug)
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.slug', $public->slug);
        $this->getJson('/api/marketplace/listings/services?equipment_category='.$lighting->slug)
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.slug', $service->slug);
    }

    public function test_ratings_count_only_visible_reviews_for_a_single_unambiguous_root(): void
    {
        [$customer, , $fixture] = CustomerBookingAccessTest::reservation('completed');
        $category = $this->category();
        $provider = $fixture->providerProfile;
        $high = $this->package($provider, $category);
        $low = $this->package($provider, $category);
        $unrated = $this->package($provider, $category);
        $child = $this->space($provider, $category);
        $reservations = function (array $root, int $rating, string $status = 'published') use ($customer, $fixture): array {
            $booking = $customer->bookings()->forceCreate($fixture->only([
                'provider_profile_id', 'status', 'total_amount', 'subtotal_amount', 'currency', 'agreed_scope',
            ]) + ['reference' => 'CT-'.Str::ulid()]);
            $review = $booking->review()->forceCreate(['rating' => $rating, 'status' => $status, 'title' => 'Private test review']);

            return [$booking, $this->bookingItem($booking, $root), $review];
        };
        [$withChildren, $root] = $reservations(['package_id' => $high->id], 5);
        $this->bookingItem($withChildren, ['space_id' => $child->id, 'parent_booking_item_id' => $root->id]);
        $this->bookingItem($withChildren, ['space_id' => $child->id, 'parent_booking_item_id' => $root->id]);
        $reservations(['package_id' => $high->id], 4);
        $reservations(['package_id' => $high->id], 1, 'hidden');
        [, , $removed] = $reservations(['package_id' => $high->id], 1);
        $removed->delete();
        [$ambiguous] = $reservations(['package_id' => $high->id], 1);
        $this->bookingItem($ambiguous, ['package_id' => $high->id]);
        $reservations(['package_id' => $high->id, 'space_id' => $child->id], 1);
        $reservations(['package_id' => $low->id], 3);
        $url = '/api/marketplace/listings/packages?category='.$category->slug;

        $this->getJson($url.'&min_rating=3&sort=-rating&per_page=1')->assertOk()
            ->assertJsonPath('meta.total', 2)->assertJsonPath('meta.last_page', 2)->assertJsonPath('data.0.slug', $high->slug)
            ->assertJsonPath('data.0.rating.average', 4.5)->assertJsonPath('data.0.rating.count', 2)->assertDontSee('Private test review');
        $this->getJson($url.'&min_rating=3&sort=-rating&per_page=1&page=2')->assertOk()
            ->assertJsonPath('data.0.slug', $low->slug)->assertJsonPath('meta.total', 2);
        $this->getJson($url.'&sort=rating')->assertOk()->assertJsonPath('data.0.slug', $low->slug)
            ->assertJsonPath('data.1.slug', $high->slug)->assertJsonPath('data.2.slug', $unrated->slug)
            ->assertJsonPath('data.2.rating', ['average' => null, 'count' => 0]);
        $this->getJson('/api/marketplace/listings/spaces/'.$child->slug)->assertOk()
            ->assertJsonPath('data.rating', ['average' => null, 'count' => 0]);
    }

    private function category(array $fields = []): Category
    {
        return Category::create($fields + ['name' => 'Catalog '.Str::ulid(), 'slug' => 'catalog-'.Str::ulid(), 'is_active' => true]);
    }

    private function provider(string $type = 'individual'): ProviderProfile
    {
        return User::factory()->create(['role' => 'provider'])->providerProfile()->forceCreate([
            'display_name' => 'Catalog fixture provider', 'slug' => 'catalog-'.Str::ulid(), 'city' => 'Amman',
            'provider_type' => $type, 'approval_status' => 'approved',
        ]);
    }

    private function space(ProviderProfile $provider, Category $category, array $fields = []): Space
    {
        return $provider->spaces()->forceCreate($fields + [
            'category_id' => $category->id, 'title' => 'Catalog space', 'slug' => 'catalog-'.Str::ulid(),
            'hourly_rate' => 25, 'capacity' => 8, 'address' => 'Fixture', 'city' => 'Amman', 'status' => 'published',
        ]);
    }

    private function service(ProviderProfile $provider, Category $category, array $fields = []): Service
    {
        return $provider->services()->forceCreate($fields + [
            'category_id' => $category->id, 'title' => 'Catalog service', 'slug' => 'catalog-'.Str::ulid(), 'status' => 'published',
            'service_kind' => 'editing', 'location_mode' => 'remote', 'pricing_unit' => 'fixed', 'price' => 50, 'is_addon_only' => false,
        ]);
    }

    private function package(ProviderProfile $provider, Category $category, array $fields = []): Package
    {
        return $provider->packages()->forceCreate($fields + [
            'category_id' => $category->id, 'title' => 'Catalog package', 'slug' => 'catalog-'.Str::ulid(),
            'status' => 'published', 'price' => 100, 'deliverables' => 'Fixture package description',
        ]);
    }

    private function bookingItem(Booking $booking, array $target): BookingItem
    {
        return $booking->items()->forceCreate($target + [
            'item_role' => 'primary', 'title_snapshot' => 'Fixture', 'quantity' => 1,
            'unit_price' => 20, 'pricing_unit_snapshot' => 'fixed', 'line_total_amount' => 20,
        ]);
    }
}
