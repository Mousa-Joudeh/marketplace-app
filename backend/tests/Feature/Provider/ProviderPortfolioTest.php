<?php

namespace Tests\Feature\Provider;

use App\Models\Category;
use App\Models\ProviderPortfolioItem;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class ProviderPortfolioTest extends TestCase
{
    use DatabaseTransactions;

    private const PORTFOLIO = '/api/provider/profile/portfolio';

    private const VIMEO = 'https://vimeo.com/12345678';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('provider-portfolio');
        config(['logging.default' => 'null']);
    }

    public function test_videos_are_canonical_and_lists_are_stable_filtered_and_bounded(): void
    {
        [$owner, $profile] = $this->provider();
        $this->asUser($owner);
        foreach (['First', 'Second'] as $title) {
            $this->postJson(self::PORTFOLIO, [
                'title' => $title, 'media_type' => 'video', 'sort_order' => 2,
                'video_url' => 'https://youtu.be/AbC_de-F012?si=synthetic',
            ])->assertCreated()->assertJsonPath('data.media_url', 'https://www.youtube.com/watch?v=AbC_de-F012');
        }
        $this->postJson(self::PORTFOLIO, [
            'title' => 'Featured first', 'media_type' => 'video', 'sort_order' => 1, 'is_featured' => true,
            'video_url' => 'https://player.vimeo.com/video/12345678',
        ])->assertCreated()->assertJsonPath('data.is_featured', true)->assertJsonPath('data.media_url', self::VIMEO);
        $this->upload()->assertCreated();
        $this->getJson(self::PORTFOLIO.'?media_type=video&per_page=2')->assertOk()
            ->assertJsonPath('data.0.title', 'Featured first')->assertJsonPath('data.1.title', 'First')
            ->assertJsonPath('meta', ['page' => 1, 'per_page' => 2, 'total' => 3, 'last_page' => 2]);
        $this->getJson('/api/providers/'.$profile->slug.'/portfolio?media_type=video&per_page=2&page=2')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Second');
        $this->getJson(self::PORTFOLIO.'?per_page=51')->assertUnprocessable()->assertJsonValidationErrors('per_page');
        $this->getJson(self::PORTFOLIO.'?sort=unapproved')->assertUnprocessable()->assertJsonValidationErrors('query');

        $id = $profile->portfolioItems()->where('title', 'First')->sole()->id;
        $this->patchJson(self::PORTFOLIO.'/'.$id, ['title' => 'Updated', 'is_featured' => true, 'video_url' => self::VIMEO])
            ->assertOk()->assertJsonPath('data.title', 'Updated')->assertJsonPath('data.media_url', self::VIMEO);
        $this->patchJson(self::PORTFOLIO.'/'.$id, ['media_type' => 'image'])
            ->assertUnprocessable()->assertJsonValidationErrors('media_type');
        $this->deleteJson(self::PORTFOLIO.'/'.$id)->assertNoContent();
        $this->assertSoftDeleted('provider_portfolio_items', ['id' => $id]);
    }

    public function test_rejects_invalid_video_urls_and_public_contact_details(): void
    {
        [$owner] = $this->provider();
        $this->asUser($owner);
        foreach ([
            'http://youtu.be/AbC_de-F012',
            'https://youtube.com.evil.test/watch?v=AbC_de-F012',
            'https://evil.test@youtube.com/watch?v=AbC_de-F012',
            'https://youtube.com/watch?v=AbC_de-F012&v=AbC_de-F013',
            'https://vimeo.com/invalid', 'https://www.youtube.com/channel/AbC_de-F012',
        ] as $url) {
            $this->postJson(self::PORTFOLIO, ['title' => 'Synthetic', 'media_type' => 'video', 'video_url' => $url])
                ->assertUnprocessable()->assertJsonValidationErrors('video_url');
        }
        $this->postJson(self::PORTFOLIO, [
            'title' => 'Synthetic', 'description' => 'Phone 079 123 4567',
            'media_type' => 'video', 'video_url' => self::VIMEO, 'space_id' => 9,
        ])->assertUnprocessable()->assertJsonValidationErrors('request');
        $this->postJson(self::PORTFOLIO, [
            'title' => 'Synthetic', 'description' => 'Phone 079 123 4567', 'media_type' => 'video', 'video_url' => self::VIMEO,
        ])->assertUnprocessable()->assertJsonValidationErrors('description');
    }

    public function test_managed_images_are_normalized_replaced_and_hidden_when_ineligible(): void
    {
        [$owner, $profile] = $this->provider();
        [$other, $foreignProfile] = $this->provider();
        $this->asUser($owner);
        $this->upload(file: UploadedFile::fake()->createWithContent('invalid.png', 'invalid'))->assertUnprocessable();
        $fixture = $this->image();
        $png = file_get_contents($fixture->getRealPath());
        $text = 'Comment'.chr(0).'synthetic image metadata';
        $chunk = 'tEXt'.$text;
        $withText = substr($png, 0, 33).pack('N', strlen($text)).$chunk.pack('N', crc32($chunk)).substr($png, 33);
        $result = $this->upload(file: UploadedFile::fake()->createWithContent('original.png', $withText))->assertCreated();
        $id = $result->json('data.id');
        $imageUrl = $result->json('data.media_url');
        $this->assertSame('/api/providers/'.$profile->slug.'/portfolio/'.$id.'/image', $imageUrl);
        $item = $profile->portfolioItems()->sole();
        $oldKey = $item->media_reference;
        $result->assertDontSee($oldKey);
        $this->get($imageUrl)->assertOk()->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Cache-Control', 'no-store, private')
            ->assertDontSee('synthetic image metadata');
        $this->get('/api/providers/'.$foreignProfile->slug.'/portfolio/'.$id.'/image')->assertNotFound();
        $this->asUser($other);
        $this->patchJson(self::PORTFOLIO.'/'.$id, ['title' => 'Foreign'])->assertNotFound();
        $this->deleteJson(self::PORTFOLIO.'/'.$id)->assertNotFound();
        $this->asUser($owner);
        $this->upload($id)->assertOk()->assertJsonPath('data.media_url', $imageUrl);
        $disk = Storage::disk('provider-portfolio');
        $disk->assertMissing($oldKey);
        $key = $item->fresh()->media_reference;
        $disk->assertExists($key);
        $owner->forceFill(['status' => 'suspended'])->saveOrFail();
        $this->get($imageUrl)->assertNotFound();
        $this->getJson('/api/providers/'.$profile->slug.'/portfolio')->assertNotFound();
        $owner->forceFill(['status' => 'active'])->saveOrFail();
        $this->deleteJson(self::PORTFOLIO.'/'.$id)->assertNoContent();
        $this->get($imageUrl)->assertNotFound();
        $disk->assertExists($key);
        $profile->delete();
        $this->getJson('/api/providers/'.$profile->slug.'/portfolio')->assertNotFound();
    }

    public function test_reconciliation_preserves_references_and_only_removes_old_managed_orphans(): void
    {
        [$owner, $profile] = $this->provider();
        $this->asUser($owner);
        $this->upload()->assertCreated();
        $item = $profile->portfolioItems()->sole();
        $reference = $item->media_reference;
        ProviderPortfolioItem::updating(fn () => false);
        $this->upload((string) $item->id)->assertServerError();
        $disk = Storage::disk('provider-portfolio');
        $this->assertSame($reference, $item->fresh()->media_reference);
        $orphan = array_values(array_diff($disk->allFiles(), [$reference]))[0];
        $this->artisan('provider:portfolio-reconcile')->expectsOutput('Removed 0 unreferenced portfolio images.')->assertSuccessful();
        $old = now()->subDays(2)->timestamp;
        touch($disk->path($reference), $old);
        touch($disk->path($orphan), $old);
        clearstatcache();
        $this->artisan('provider:portfolio-reconcile')->expectsOutput('Removed 1 unreferenced portfolio images.')->assertSuccessful();
        $disk->assertExists($reference);
        $disk->assertMissing($orphan);
    }

    public function test_legacy_media_is_projected_safely_without_modifying_links(): void
    {
        [$owner, $profile] = $this->provider();
        $image = $profile->portfolioItems()->create([
            'title' => 'Private contact legacy@example.test', 'media_type' => 'image', 'media_reference' => '../legacy/private.png',
            'thumbnail_path' => '../legacy/private-thumb.png',
        ]);
        $video = $profile->portfolioItems()->create([
            'title' => 'Safe older video', 'media_type' => 'video', 'media_reference' => 'https://player.vimeo.com/video/12345678',
        ]);
        $this->getJson('/api/providers/'.$profile->slug.'/portfolio')->assertOk()
            ->assertJsonPath('data.0.title', '')->assertJsonPath('data.0.media_url', null)
            ->assertJsonPath('data.1.media_url', self::VIMEO)->assertDontSee('../legacy');
        $this->get('/api/providers/'.$profile->slug.'/portfolio/'.$image->id.'/image')->assertNotFound();
        $this->asUser($owner);
        $this->patchJson(self::PORTFOLIO.'/'.$video->id, ['title' => 'Rewrite'])->assertConflict();
        $this->deleteJson(self::PORTFOLIO.'/'.$image->id)->assertConflict();
        $this->assertSame('../legacy/private.png', $image->fresh()->media_reference);
        $this->assertSame('https://player.vimeo.com/video/12345678', $video->fresh()->media_reference);
    }

    public function test_public_listing_links_require_ownership_and_catalog_eligibility(): void
    {
        [$owner, $profile] = $this->provider();
        [, $other] = $this->provider();
        $category = Category::create(['name' => 'Portfolio category', 'slug' => (string) Str::ulid(), 'is_active' => true]);
        $inactive = Category::create(['name' => 'Inactive category', 'slug' => (string) Str::ulid(), 'is_active' => false]);
        $space = fn (ProviderProfile $provider, Category $category, array $fields = []) => $provider->spaces()->forceCreate($fields + [
            'category_id' => $category->id, 'slug' => (string) Str::ulid(), 'title' => 'Portfolio space', 'status' => 'published',
            'hourly_rate' => 25, 'capacity' => 8, 'address' => 'Fixture', 'city' => 'Amman',
        ]);
        $eligible = $space($profile, $category, ['provider_managed' => true]);
        $foreign = $space($other, $category);
        $deleted = $space($profile, $category);
        $deleted->delete();
        $service = $profile->services()->forceCreate([
            'category_id' => $category->id, 'slug' => (string) Str::ulid(), 'title' => 'Hidden service', 'status' => 'hidden',
            'service_kind' => 'editing', 'location_mode' => 'remote', 'pricing_unit' => 'fixed', 'price' => 50, 'is_addon_only' => false,
            'provider_managed' => true,
        ]);
        $package = $profile->packages()->forceCreate([
            'category_id' => $inactive->id, 'slug' => (string) Str::ulid(), 'title' => 'Inactive package',
            'status' => 'published', 'price' => 100, 'deliverables' => 'Fixture package description', 'provider_managed' => true,
        ]);
        $url = '/api/providers/'.$profile->slug.'/portfolio';
        $this->getJson($url)->assertOk()->assertJsonPath('data', []);

        foreach ([
            ['space_id' => $eligible->id, 'service_id' => $service->id, 'package_id' => $package->id],
            ['space_id' => $foreign->id],
            ['space_id' => $deleted->id],
            [],
        ] as $order => $links) {
            $profile->portfolioItems()->forceCreate($links + [
                'title' => 'Portfolio fixture', 'media_type' => 'video', 'media_reference' => self::VIMEO, 'sort_order' => $order,
            ]);
        }

        $this->getJson($url)->assertOk()->assertJsonPath('meta.total', 4)
            ->assertJsonPath('data.0.listing_links', [['type' => 'spaces', 'slug' => $eligible->slug]])
            ->assertJsonMissingPath('data.0.space_id')->assertJsonMissingPath('data.0.media_reference')
            ->assertJsonMissingPath('data.1.listing_links')->assertJsonMissingPath('data.2.listing_links')
            ->assertJsonMissingPath('data.3.listing_links');

        $service->forceFill(['status' => 'published'])->saveOrFail();
        $inactive->forceFill(['is_active' => true])->saveOrFail();
        $this->getJson($url.'?per_page=1')->assertOk()->assertJsonPath('meta.last_page', 4)
            ->assertJsonPath('data.0.listing_links', [
                ['type' => 'spaces', 'slug' => $eligible->slug],
                ['type' => 'services', 'slug' => $service->slug],
                ['type' => 'packages', 'slug' => $package->slug],
            ]);

        $this->asUser($owner);
        $this->getJson(self::PORTFOLIO)->assertOk()->assertJsonPath('meta.total', 4)
            ->assertJsonMissingPath('data.0.listing_links')->assertJsonMissingPath('data.0.space_id');

        $profile->forceFill(['provider_type' => null])->saveOrFail();
        $owner->forceFill(['email_verified_at' => null])->saveOrFail();
        $this->getJson($url)->assertOk()->assertJsonMissingPath('data.0.listing_links');
    }

    public function test_independent_sessions_cannot_exceed_the_live_portfolio_cap(): void
    {
        $db = DB::build(DB::connection()->getConfig());
        $owner = User::factory()->make(['role' => 'provider', 'status' => 'active', 'email_verified_at' => now()]);
        $owner->setConnection($db->getName())->saveOrFail();
        $profile = $owner->providerProfile()->forceCreate([
            'display_name' => 'Synthetic cap race', 'slug' => 'm14-'.Str::ulid(), 'city' => 'Amman',
            'approval_status' => 'approved', 'provider_type' => 'individual',
        ]);
        $workers = [];
        $workerIds = [];

        try {
            $entries = array_fill(0, 49, [
                'provider_profile_id' => $profile->id, 'title' => 'Synthetic existing', 'media_type' => 'video',
                'media_reference' => 'm1-video:'.self::VIMEO, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $db->table('provider_portfolio_items')->insert($entries);
            $db->beginTransaction();
            $db->table('provider_profiles')->where('id', $profile->id)->lockForUpdate()->first();
            for ($index = 0; $index < 2; $index++) {
                $worker = $this->createWorker($owner->id);
                $workers[] = $worker;
                $worker->start();
                $output = '';
                $this->assertTrue($worker->waitUntil(function ($type, $chunk) use (&$output): bool {
                    $output .= $chunk;

                    return preg_match('/READY=(\d+)\R/', $output) === 1;
                }));
                preg_match('/READY=(\d+)/', $output, $match);
                $workerIds[] = (int) $match[1];
            }
            $this->assertNotSame($workerIds[0], $workerIds[1]);
            $deadline = microtime(true) + 5;
            do {
                $waiting = array_filter($db->select('SHOW FULL PROCESSLIST'), fn (object $row): bool =>
                    in_array((int) $row->Id, $workerIds, true) && str_contains(strtolower($row->Info ?? ''), 'for update'));
                if (count($waiting) === 2) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
            $this->assertCount(2, $waiting);
            $db->commit();

            $results = [];
            foreach ($workers as $worker) {
                $this->assertSame(0, $worker->wait());
                preg_match('/RESULT=(\d+)/', $worker->getOutput(), $match);
                $results[] = (int) $match[1];
            }
            sort($results);
            $this->assertSame([201, 409], $results);
            $this->assertSame(50, $profile->portfolioItems()->count());
        } finally {
            if ($db->transactionLevel() !== 0) {
                $db->rollBack();
            }
            foreach ($workers as $worker) {
                if ($worker->isRunning()) {
                    $worker->stop(1);
                }
            }
            $profile->portfolioItems()->withTrashed()->forceDelete();
            $profile->forceDelete();
            $owner->forceDelete();
            $db->disconnect();
        }
    }

    private function createWorker(int $ownerId): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $test = new class('portfolioWorker') extends Tests\TestCase {};
            try {
                $app = $test->createApplication();
                $db = $app->make('db')->connection();
                $server = $db->selectOne('SELECT CONNECTION_ID() AS id', [], false);
            } catch (RuntimeException) {
                fwrite(STDERR, 'Portfolio worker could not verify the isolated MySQL target.'.PHP_EOL);
                exit(2);
            }
            $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
            $request = Illuminate\Http\Request::create('/api/provider/profile/portfolio', 'POST', [
                'title' => 'Synthetic cap competitor', 'media_type' => 'video', 'video_url' => 'https://vimeo.com/12345678',
            ], server: ['HTTP_ACCEPT' => 'application/json']);
            $app->instance('request', $request);
            $actor = App\Models\User::findOrFail($argv[1]);
            Illuminate\Support\Facades\Auth::guard('web')->setUser($actor);
            echo 'READY='.$server->id.PHP_EOL;
            flush();
            $response = $kernel->handle($request);
            echo 'RESULT='.$response->getStatusCode().PHP_EOL;
            PHP;

        $target = [
            'CONCURRENCY_TEST_DB_DATABASE' => getenv('CONCURRENCY_TEST_DB_DATABASE'),
            'CONCURRENCY_TEST_DB_PORT' => getenv('CONCURRENCY_TEST_DB_PORT'),
            'CONCURRENCY_TEST_DB_SERVER_UUID' => getenv('CONCURRENCY_TEST_DB_SERVER_UUID'),
        ];

        return new Process([PHP_BINARY, '-r', $code, '--', (string) $ownerId], base_path(), $target, timeout: 15);
    }

    private function provider(): array
    {
        $owner = User::factory()->create(['role' => 'provider', 'status' => 'active', 'email_verified_at' => now()]);
        $profile = $owner->providerProfile()->forceCreate([
            'display_name' => 'Synthetic Studio', 'city' => 'Amman', 'slug' => 'm14-'.Str::ulid(),
            'approval_status' => 'approved', 'provider_type' => 'individual',
        ]);

        return [$owner, $profile];
    }

    private function asUser(User $user): void
    {
        Auth::forgetGuards();
        $this->actingAs($user, 'web');
    }

    private function upload(?string $id = null, ?UploadedFile $file = null)
    {
        return $this->post(self::PORTFOLIO.($id === null ? '' : '/'.$id),
            ['title' => 'Synthetic image', 'media_type' => 'image', 'image' => $file ?? $this->image()]
                + ($id === null ? [] : ['_method' => 'PATCH']),
            ['Accept' => 'application/json']);
    }

    private function image(): UploadedFile
    {
        return UploadedFile::fake()->image('synthetic.png', 4, 4);
    }
}
