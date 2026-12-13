<?php

namespace Database\Seeders;

use App\Actions\Admin\UpdateCatalogStatus;
use App\Models\Equipment;
use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Services\Catalog\CatalogReadiness;
use App\Services\Provider\ProviderCatalogImages;
use App\Services\Provider\ProviderPortfolio;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class ShowcasePublicationSeeder extends ShowcaseSeeder
{
    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        $name = $connection->getName();
        $catalog = self::showcaseMediaDisk('provider-catalog');
        $portfolio = self::showcaseMediaDisk('provider-portfolio');
        $admin = self::showcaseAdmin($connection);
        $readiness = app(CatalogReadiness::class);
        $plan = [];

        foreach (self::publicationPlan($anchor) as $row) {
            $type = $row['type'];
            $field = $type === 'equipment' ? 'inventory_code' : 'slug';
            $listing = $row['model']::on($name)->where($field, $row['key'])->firstOrFail();
            if ($listing->status === 'hidden' && $row['desired_status'] !== 'hidden') {
                throw new RuntimeException('A moderated showcase listing differs from its publication plan.');
            }
            $this->assertCatalogMedia($listing, $catalog);
            if ($listing instanceof Equipment) {
                continue;
            }

            $owner = ProviderProfile::on($name)->operational()->whereKey($listing->provider_profile_id)->firstOrFail();
            if (! str_starts_with($owner->slug, 'showcase-provider-') || ! $listing->category?->is_active
                || ! $owner->user?->hasVerifiedEmail()) {
                throw new RuntimeException('The showcase listing owner or category is ineligible.');
            }
            $readiness->ensurePublishable($listing);
            $components = $listing instanceof Package ? $listing->items()->with(['space', 'service', 'equipment'])->get()
                ->map(fn ($item) => $item->space ?? $item->service ?? $item->equipment) : collect([$listing]);
            foreach ($components as $resource) {
                if ($resource instanceof Service && $resource->space_id !== null) {
                    $this->assertCatalogMedia($resource->space, $catalog);
                }
                if ($resource !== $listing) {
                    $this->assertCatalogMedia($resource, $catalog);
                }
            }
            $plan[] = [$row['model'], $listing, $row['desired_status']];
        }

        $count = 0;
        $profiles = ProviderProfile::on($name)->operational()->where('slug', 'like', 'showcase-provider-%')
            ->with('portfolioItems')->get();
        $portfolioTypes = [];
        foreach ($profiles as $profile) {
            foreach ($profile->portfolioItems as $item) {
                if (! ProviderPortfolio::isManagedImage($item) || ! $portfolio->exists($item->media_reference)) {
                    throw new RuntimeException('Showcase portfolio contains missing or unmanaged images.');
                }
                $portfolioTypes[$profile->provider_type] = true;
                $count++;
            }
        }
        if ($count < 1000 || ! isset($portfolioTypes['individual'], $portfolioTypes['business'])) {
            throw new RuntimeException('The showcase portfolio target needs 1,000 managed images across both provider types.');
        }

        // The existing admin action uses the default connection. Bind it only inside the guarded transaction.
        $previousConnection = DB::getDefaultConnection();
        DB::setDefaultConnection($name);
        try {
            $action = app(UpdateCatalogStatus::class);
            foreach ($plan as [$model, $listing, $desired]) {
                $id = (string) $listing->getKey();
                if ($listing->status === 'draft') {
                    $listing = $action->execute($model, $id, (int) $admin->id, 'published', 'Showcase catalog publication');
                }
                if ($desired === 'hidden' && $listing->status === 'published') {
                    $action->execute($model, $id, (int) $admin->id, 'hidden', 'Showcase moderation scenario');
                }
            }
        } finally {
            DB::setDefaultConnection($previousConnection);
        }
    }

    public static function publicationPlan(CarbonImmutable $anchor): iterable
    {
        foreach (ShowcaseCatalogSeeder::inventory($anchor) as $row) {
            if (in_array($row['desired_status'], ['published', 'hidden'], true)
                || ($row['type'] === 'equipment' && $row['desired_status'] !== 'archived')) {
                yield $row;
            }
        }
    }

    private function assertCatalogMedia($listing, FilesystemAdapter $disk): void
    {
        $images = $listing->catalogImages()->get();
        if ($images->isEmpty() || $images->count() > 10 || $images->where('is_cover', true)->count() !== 1) {
            throw new RuntimeException('Showcase catalog requires a complete image gallery.');
        }
        foreach ($images as $image) {
            $key = $image->storage_key;
            if (! is_string($key) || ! ProviderCatalogImages::isManagedKey($key)
                || ! str_starts_with($key, 'provider-catalog/v1/'.$listing->provider_profile_id.'/')
                || ! $disk->exists($key)) {
                throw new RuntimeException('Showcase listing contains missing or incorrectly owned media.');
            }
        }
    }
}
