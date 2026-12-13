<?php

namespace Database\Seeders;

use App\Models\Equipment;
use App\Models\ProviderProfile;
use App\Services\Catalog\PublicCatalog;
use App\Services\Provider\ProviderImageStorage;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use RuntimeException;

final class ShowcaseMediaSeeder extends ShowcaseSeeder
{
    private const SOURCES = [
        'pexels' => ['www.pexels.com', '~^/photo/[a-z0-9-]+-\d+/?$~'],
        'unsplash' => ['unsplash.com', '~^/photos/[A-Za-z0-9_-]+/?$~'],
    ];

    private const LABEL = 'Showcase stock example';

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        $source = self::privateShowcaseDirectory('showcase-source');
        $manifest = $source.DIRECTORY_SEPARATOR.'manifest.json';
        if (! is_file($manifest) || is_link($manifest) || filesize($manifest) > 8 * 1024 * 1024) {
            throw new RuntimeException('A local showcase media manifest is required.');
        }
        $groups = self::validateManifest(json_decode(file_get_contents($manifest), true, 512, JSON_THROW_ON_ERROR));
        $catalog = self::showcaseMediaDisk('provider-catalog');
        $portfolio = self::showcaseMediaDisk('provider-portfolio');
        $name = $connection->getName();
        $models = PublicCatalog::TYPES + ['equipment' => Equipment::class];
        $fingerprints = [];
        $coverFingerprints = [];

        foreach ($groups as $rows) {
            $first = $rows[0];
            $kind = $first['kind'];
            if ($kind === 'portfolio') {
                $target = ProviderProfile::on($name)->operational()->where('slug', $first['target'])->firstOrFail();
                $owner = $target;
                $relation = $target->portfolioItems();
                $disk = $portfolio;
            } else {
                $field = $kind === 'equipment' ? 'inventory_code' : 'slug';
                $target = $models[$kind]::on($name)->where($field, $first['target'])->firstOrFail();
                $owner = ProviderProfile::on($name)->operational()->whereKey($target->provider_profile_id)->firstOrFail();
                $relation = $target->catalogImages();
                $disk = $catalog;
            }
            if (! str_starts_with($owner->slug, 'showcase-provider-')) {
                throw new RuntimeException('Media target is outside owned showcase inventory.');
            }

            $existing = $relation->get()->groupBy('sort_order');
            if ($existing->count() > count($rows)) {
                throw new RuntimeException('Showcase import cannot shrink an existing gallery.');
            }

            foreach ($rows as $row) {
                $file = $source.DIRECTORY_SEPARATOR.$row['file'];
                if (! is_file($file) || is_link($file) || filesize($file) > ProviderImageStorage::MAX_KIB * 1024) {
                    throw new RuntimeException('Missing or oversized local showcase image: '.$row['file']);
                }
                $bytes = self::normalizedWebp($file);
                [$width, $height] = getimagesizefromstring($bytes);
                $digest = hash('sha256', $bytes);
                $fingerprints[$digest] = ($fingerprints[$digest] ?? 0) + 1;
                if ($fingerprints[$digest] > 2 || ($row['position'] === 0 && isset($coverFingerprints[$digest]))) {
                    throw new RuntimeException('Showcase image bytes are repeated across covers or overused.');
                }
                if ($row['position'] === 0) {
                    $coverFingerprints[$digest] = true;
                }
                $key = self::storageKey($kind, (int) $owner->id, $row['target'], $row['position'], $bytes);
                $items = $existing->get($row['position']);
                if ($items?->count() > 1) {
                    throw new RuntimeException('Showcase gallery slots must be unique.');
                }
                $item = $items?->first();
                $currentKey = $kind === 'portfolio' ? $item?->media_reference : $item?->storage_key;
                if ($item && (! str_starts_with((string) ($kind === 'portfolio' ? $item->title : $item->caption), self::LABEL)
                    || $currentKey !== $key)) {
                    throw new RuntimeException('Showcase media slots are immutable once imported.');
                }

                if (! $disk->exists($key)) {
                    $disk->put($key, $bytes);
                } elseif (hash('sha256', $disk->get($key)) !== hash('sha256', $bytes)) {
                    throw new RuntimeException('Conflicting showcase media storage key.');
                }

                if ($item) {
                    continue;
                }
                $fields = ['sort_order' => $row['position']];
                $fields += $kind === 'portfolio'
                    ? ['title' => self::LABEL.' — '.$row['title'], 'description' => $row['source'],
                        'media_type' => 'image', 'media_reference' => $key, 'is_featured' => $row['position'] === 0]
                    : ['caption' => self::LABEL, 'alt_text' => $row['title'], 'storage_key' => $key,
                        'width_px' => $width, 'height_px' => $height, 'is_cover' => $row['position'] === 0];
                $relation->create($fields);
            }
        }
    }

    public static function validateManifest(mixed $manifest): array
    {
        if (! is_array($manifest) || ! array_is_list($manifest) || $manifest === [] || count($manifest) > 15000) {
            throw new RuntimeException('Expected a bounded, nonempty showcase image manifest.');
        }

        $groups = [];
        $uses = [];
        $covers = [];
        $files = [];
        foreach ($manifest as $row) {
            if (! is_array($row) || ! is_string($row['kind'] ?? null) || ! is_string($row['target'] ?? null)
                || ! is_string($row['file'] ?? null) || ! is_string($row['title'] ?? null)
                || trim($row['title']) === '' || mb_strlen($row['title']) > 120 || ! is_int($row['position'] ?? null)
                || ! preg_match('/\A[a-zA-Z0-9][a-zA-Z0-9._-]{0,110}\.(?:jpg|jpeg|png|webp)\z/i', $row['file'])) {
                throw new RuntimeException('Invalid showcase media manifest row.');
            }
            $kind = $row['kind'];
            $targetKind = $kind === 'portfolio' ? 'provider' : $kind;
            if (! in_array($kind, ['spaces', 'services', 'packages', 'equipment', 'portfolio'], true)
                || ! preg_match('/\Ashowcase-'.preg_quote($targetKind, '/').'-[0-9]{3,4}\z/', $row['target'])
                || $row['position'] < 0 || $row['position'] >= ($kind === 'portfolio' ? 50 : 10)) {
                throw new RuntimeException('Invalid showcase target or gallery slot.');
            }
            self::validateSource($row['source'] ?? null, $row['license'] ?? null);
            $source = rtrim($row['source'], '/');
            $slot = $row['position'];
            $group = $kind.'|'.$row['target'];
            $file = strtolower($row['file']);
            $uses[$source] = ($uses[$source] ?? 0) + 1;
            if ($uses[$source] > 2 || isset($groups[$group][$slot]) || ($slot === 0 && isset($covers[$source]))
                || (isset($files[$file]) && $files[$file] !== $source)
                || in_array($source, array_column($groups[$group] ?? [], 'source'), true)) {
                throw new RuntimeException('Duplicate, overused or conflicting showcase media.');
            }
            if ($slot === 0) {
                $covers[$source] = true;
            }
            $files[$file] = $source;
            $row['source'] = $source;
            $groups[$group][$slot] = $row;
        }
        foreach ($groups as &$rows) {
            ksort($rows);
            if (! array_is_list($rows)) {
                throw new RuntimeException('Showcase galleries must have a cover and contiguous slot numbers.');
            }
        }

        return $groups;
    }

    private static function validateSource(mixed $source, mixed $license): void
    {
        if (! is_string($source) || ! is_string($license) || strlen($source) > 400 || ! isset(self::SOURCES[$license])) {
            throw new RuntimeException('Missing or unsupported showcase image source.');
        }
        $parts = parse_url($source);
        [$host, $pattern] = self::SOURCES[$license];
        if (! $parts || ($parts['scheme'] ?? null) !== 'https' || ($parts['host'] ?? null) !== $host
            || array_diff(array_keys($parts), ['scheme', 'host', 'path']) !== []
            || ! preg_match($pattern, $parts['path'] ?? '')) {
            throw new RuntimeException('Use the canonical image source page and matching license.');
        }
    }

    private static function normalizedWebp(string $file): string
    {
        $normalizer = app(ProviderImageStorage::class);
        $input = $normalizer->normalize(new UploadedFile($file, basename($file), null, null, true));
        $image = imagecreatefromstring($input['bytes']);
        $scale = min(1, 1920 / max(imagesx($image), imagesy($image)));
        if (max(imagesx($image), imagesy($image)) < 640) {
            throw new RuntimeException('Showcase artwork requires at least 640 pixels on its longest side.');
        }
        if ($scale < 1) {
            $image = imagescale($image, (int) (imagesx($image) * $scale), (int) (imagesy($image) * $scale));
        }
        if (! $image || ! function_exists('imagewebp')) {
            throw new RuntimeException('Showcase WebP processing is unavailable.');
        }
        imagesavealpha($image, true);
        ob_start();
        try {
            $ok = imagewebp($image, null, 82);
            $bytes = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        if (! $ok || ! is_string($bytes) || (getimagesizefromstring($bytes)[2] ?? null) !== IMAGETYPE_WEBP) {
            throw new RuntimeException('Showcase WebP optimization failed.');
        }

        return $bytes;
    }

    public static function storageKey(string $kind, int $owner, string $target, int $slot, string $bytes): string
    {
        $value = Str::substr(hash('sha256', implode('|', [$kind, $owner, $target, $slot, hash('sha256', $bytes)])), 0, 26);
        $prefix = $kind === 'portfolio' ? 'm1-portfolio' : 'provider-catalog/v1';

        return "$prefix/$owner/$value.webp";
    }
}
