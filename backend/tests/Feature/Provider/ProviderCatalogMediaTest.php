<?php

namespace Tests\Feature\Provider;

use App\Models\CatalogImage;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class ProviderCatalogMediaTest extends TestCase
{
    use DatabaseTransactions;

    public function test_catalog_previews_reject_private_namespaces_and_foreign_managed_keys(): void
    {
        config(['filesystems.default' => 'local']);
        $local = Storage::fake('local');
        $managed = Storage::fake('provider-catalog');
        [$owner, $profile] = ProviderCatalogTest::provider();
        [, $other] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $foreignKey = 'provider-catalog/v1/'.$other->id.'/'.str_repeat('a', 26).'.png';
        $upload = $this->image();
        $bytes = $upload->get();
        $managed->put($foreignKey, $bytes);

        foreach (['legacy/cover.png', 'customer-projects/private.png', 'provider-bookings/private.png', $foreignKey] as $key) {
            if ($key !== $foreignKey) {
                $local->put($key, $bytes);
            }
            $image = $space->catalogImages()->forceCreate(['storage_key' => $key, 'sort_order' => 0, 'is_cover' => false]);
            $adminPath = '/api/admin/catalog/spaces/'.$space->id.'/images/'.$image->id;
            $providerPath = '/api/provider/catalog/spaces/'.$space->id.'/images/'.$image->id;
            $status = $key === 'legacy/cover.png' ? 200 : 404;
            $this->asUser($admin);
            $this->get($adminPath)->assertStatus($status);
            $this->asUser($owner);
            $this->get($providerPath)->assertStatus($status);
        }

        $this->deleteJson($providerPath)->assertNoContent();
        $managed->assertExists($foreignKey);
    }

    public function test_legacy_readiness_admin_preview_and_last_image_removal(): void
    {
        Storage::fake('provider-catalog');
        [$owner, $profile] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $path = '/api/provider/catalog/spaces/'.$space->id.'/images';
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $adminPath = '/api/admin/catalog/spaces/'.$space->id;
        $this->actingAs($admin, 'web')->patchJson($adminPath.'/status', ['status' => 'published'])->assertOk();

        $this->asUser($owner);
        $this->post($path, ['file' => UploadedFile::fake()->create('bad.png', 10, 'image/png')], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $image = $this->post($path, ['file' => $this->image(), 'is_cover' => 1], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.is_cover', true)->assertJsonMissingPath('data.storage_key')->json('data');
        $key = $space->catalogImages()->findOrFail($image['id'])->storage_key;
        Storage::disk('provider-catalog')->assertExists($key);
        $this->assertSame('draft', $space->fresh()->status);
        $this->assertTrue((bool) $space->fresh()->provider_managed);
        $this->get($image['url'])->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertDatabaseHas('marketplace_activity_events', ['event_type' => 'provider.catalog.image_accessed', 'subject_id' => $image['id']]);

        [$other] = ProviderCatalogTest::provider();
        $this->asUser($other);
        $this->getJson($image['url'])->assertNotFound();
        $this->asUser($admin);
        $this->get($adminPath.'/images/'.$image['id'])->assertOk();
        $this->patchJson($adminPath.'/status', ['status' => 'published'])->assertOk();
        $this->asUser($owner);
        $this->post($image['url'], ['_method' => 'PATCH', 'file' => $this->image(6)], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.width_px', 6);
        Storage::disk('provider-catalog')->assertMissing($key);
        $this->deleteJson($image['url'])->assertNoContent();
        $this->assertSame('draft', $space->fresh()->status);
        $this->asUser($admin);
        $this->patchJson($adminPath.'/status', ['status' => 'published'])->assertConflict();
    }

    public function test_managed_space_is_public_only_between_admin_publication_and_hiding(): void
    {
        Storage::fake('provider-catalog');
        [$owner, $profile] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $publicPath = '/api/marketplace/listings/spaces/'.$space->slug;
        $statusPath = '/api/admin/catalog/spaces/'.$space->id.'/status';

        $this->asUser($owner);
        $this->post('/api/provider/catalog/spaces/'.$space->id.'/images', [
            'file' => $this->image(), 'is_cover' => 1,
        ], ['Accept' => 'application/json'])->assertCreated();
        $this->getJson($publicPath)->assertNotFound();

        $this->asUser($admin);
        $this->patchJson($statusPath, ['status' => 'published'])->assertOk();
        $this->getJson($publicPath)->assertOk();
        $this->patchJson($statusPath, ['status' => 'hidden', 'reason' => 'Moderation fixture'])->assertOk();
        $this->getJson($publicPath)->assertNotFound();
    }

    public function test_failed_image_write_rolls_back_demotion_and_removes_staged_bytes(): void
    {
        $disk = Storage::fake('provider-catalog');
        [$owner, $profile] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $space->forceFill(['status' => 'published'])->saveOrFail();
        $event = 'eloquent.created: '.CatalogImage::class;
        Event::listen($event, fn () => throw new \RuntimeException('Synthetic image transaction failure'));
        try {
            $this->actingAs($owner, 'web')->post('/api/provider/catalog/spaces/'.$space->id.'/images',
                ['file' => $this->image()], ['Accept' => 'application/json'])->assertServerError();
        } finally {
            Event::forget($event);
        }

        $this->assertSame('published', $space->fresh()->status);
        $this->assertSame(0, $space->catalogImages()->count());
        $this->assertSame([], $disk->allFiles());
    }

    private function asUser(User $user): void
    {
        Auth::forgetGuards();
        $this->actingAs($user, 'web');
    }

    private function image(int $width = 4): UploadedFile
    {
        return UploadedFile::fake()->image('synthetic.png', $width, 4);
    }
}
