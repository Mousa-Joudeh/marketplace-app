<?php

namespace Tests\Feature;

use App\Models\ProviderPortfolioItem;
use App\Services\Provider\ProviderCatalogImages;
use App\Services\Provider\ProviderPortfolio;
use Carbon\CarbonImmutable;
use Database\Seeders\ShowcaseMediaSeeder;
use Database\Seeders\ShowcasePublicationSeeder;
use Database\Seeders\ShowcaseSeeder;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;
use RuntimeException;

final class ShowcaseMediaPublicationTest extends TestCase
{
    public function test_manifest_preserves_order_and_accepts_two_gallery_sizes(): void
    {
        $second = self::row(['position' => 1, 'file' => 'detail.webp', 'source' => 'https://unsplash.com/photos/test-study-id', 'license' => 'unsplash']);
        $portfolio = self::row(['kind' => 'portfolio', 'target' => 'showcase-provider-001', 'file' => 'portfolio.webp',
            'source' => 'https://www.pexels.com/photo/studio-ready-for-a-photoshoot-6989087/']);
        $result = ShowcaseMediaSeeder::validateManifest([$second, $portfolio, self::row()]);
        self::assertSame([0, 1], array_column($result['spaces|showcase-spaces-0001'], 'position'));
        self::assertCount(1, $result['portfolio|showcase-provider-001']);
    }

    #[DataProvider('invalidManifests')]
    public function test_rejects_untrusted_or_repetitive_manifest_rows(array $rows): void
    {
        $this->expectException(RuntimeException::class);
        ShowcaseMediaSeeder::validateManifest($rows);
    }

    public static function invalidManifests(): array
    {
        return [
            'traversal' => [[self::row(['file' => '../cover.webp'])]],
            'foreign source' => [[self::row(['source' => 'https://example.test/photo/item-1234'])]],
            'URL credentials' => [[self::row(['source' => 'https://user@www.pexels.com/photo/item-1234'])]],
            'gallery without cover' => [[self::row(['position' => 1])]],
            'production target' => [[self::row(['target' => 'studio-amman'])]],
            'duplicate slot' => [[self::row(), self::row()]],
            'duplicate cover' => [[self::row(), self::row(['target' => 'showcase-spaces-0002'])]],
            'same image within a gallery' => [[self::row(), self::row(['position' => 1])]],
        ];
    }

    public function test_keys_are_retry_stable_and_scoped_to_the_owner_and_slot(): void
    {
        $key = ShowcaseMediaSeeder::storageKey('spaces', 12, 'showcase-spaces-0001', 0, 'sample');
        self::assertTrue(ProviderCatalogImages::isManagedKey($key));
        self::assertStringStartsWith('provider-catalog/v1/12/', $key);
        self::assertSame($key, ShowcaseMediaSeeder::storageKey('spaces', 12, 'showcase-spaces-0001', 0, 'sample'));
        self::assertNotSame($key, ShowcaseMediaSeeder::storageKey('spaces', 12, 'showcase-spaces-0001', 1, 'sample'));

        $portfolio = new ProviderPortfolioItem;
        $portfolio->forceFill(['provider_profile_id' => 12, 'media_type' => 'image',
            'media_reference' => ShowcaseMediaSeeder::storageKey('portfolio', 12, 'showcase-provider-012', 0, 'sample')]);
        self::assertTrue(ProviderPortfolio::isManagedImage($portfolio));
        $portfolio->provider_profile_id = 13;
        self::assertFalse(ProviderPortfolio::isManagedImage($portfolio));
    }

    public function test_publication_plan_preserves_drafts_and_archives_and_uses_the_shared_guard(): void
    {
        $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
        $plan = iterator_to_array(ShowcasePublicationSeeder::publicationPlan($anchor), false);
        $catalog = array_filter($plan, fn ($item) => $item['type'] !== 'equipment');
        self::assertEqualsCanonicalizing(['published', 'hidden'], array_unique(array_column($catalog, 'desired_status')));
        self::assertNotContains('archived', array_column($plan, 'desired_status'));
        self::assertContains('equipment', array_column($plan, 'type'));
        foreach ([ShowcaseMediaSeeder::class, ShowcasePublicationSeeder::class] as $class) {
            $run = new ReflectionMethod($class, 'run');
            self::assertTrue($run->isFinal());
            self::assertSame(ShowcaseSeeder::class, $run->getDeclaringClass()->getName());
        }
    }

    public function test_staged_source_bank_validates_without_importing(): void
    {
        $root = dirname(__DIR__, 2).'/storage/app/private/showcase-source';
        if (! is_file($root.'/manifest.json')) {
            self::markTestSkipped('No local showcase source bank is staged.');
        }
        $manifest = json_decode(file_get_contents($root.'/manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        ShowcaseMediaSeeder::validateManifest($manifest);
        $orientations = [];
        foreach ($manifest as $row) {
            self::assertFileExists($root.'/'.$row['file']);
            $dimensions = getimagesize($root.'/'.$row['file']);
            self::assertSame(IMAGETYPE_WEBP, $dimensions[2]);
            self::assertGreaterThanOrEqual(640, max($dimensions[0], $dimensions[1]));
            self::assertLessThanOrEqual(1600, max($dimensions[0], $dimensions[1]));
            $orientations[$dimensions[0] > $dimensions[1] ? 'landscape' : 'portrait'] = true;
        }
        self::assertCount(2, $orientations);
    }

    private static function row(array $overrides = []): array
    {
        return array_replace([
            'kind' => 'spaces', 'target' => 'showcase-spaces-0001', 'position' => 0, 'file' => 'cover.webp',
            'title' => 'Sunlit industrial studio', 'license' => 'pexels',
            'source' => 'https://www.pexels.com/photo/sunlit-industrial-interior-with-large-windows-30335238/',
        ], $overrides);
    }
}
