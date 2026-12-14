<?php

namespace App\Services\Provider;

use App\Models\ProviderPortfolioItem;
use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use League\Flysystem\FileAttributes;
use League\Flysystem\FilesystemException;
use RuntimeException;

final class ProviderPortfolio
{
    private const IMAGE_PREFIX = 'm1-portfolio';

    private const VIDEO_PREFIX = 'm1-video:';

    private const LIMIT = 50;

    private const METADATA = ['title', 'description', 'sort_order', 'is_featured'];

    private const IMAGE_TYPES = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];

    public function __construct(private ProviderImageStorage $images) {}

    public function list(ProviderProfile $profile, array $query, bool $includeListingKeys = false): LengthAwarePaginator
    {
        $items = $profile->portfolioItems();
        if (isset($query['media_type'])) {
            $items->where('media_type', $query['media_type']);
        }

        $columns = ['id', 'provider_profile_id', 'title', 'description', 'media_type', 'media_reference', 'sort_order', 'is_featured'];
        if ($includeListingKeys) {
            $columns = [...$columns, 'space_id', 'service_id', 'package_id'];
        }

        return $items->orderBy('sort_order')->orderBy('id')->paginate(
            (int) ($query['per_page'] ?? 20),
            $columns,
            'page',
            (int) ($query['page'] ?? 1),
        );
    }

    public function create(User $owner, array $input): ProviderPortfolioItem
    {
        return $owner->getConnection()->transaction(function () use ($owner, $input): ProviderPortfolioItem {
            $profile = ProviderProfile::lockOperationalFor($owner);
            abort_if($profile->portfolioItems()->count() >= self::LIMIT, 409, 'A portfolio can contain at most 50 live items.');

            $item = $profile->portfolioItems()->make(
                Arr::only($input, self::METADATA) + [
                    'media_type' => $input['media_type'],
                    'media_reference' => $this->newMedia($profile, $input),
                    'sort_order' => 0,
                    'is_featured' => false,
                ],
            );
            abort_unless($item->save(), 500, 'The portfolio item could not be saved.');

            return $item->setRelation('providerProfile', $profile);
        });
    }

    public function update(User $owner, string $id, array $input): ProviderPortfolioItem
    {
        return $owner->getConnection()->transaction(function () use ($owner, $id, $input): ProviderPortfolioItem {
            $profile = ProviderProfile::lockOperationalFor($owner);
            $item = $this->ownedItem($owner, $profile, $id);
            $type = $item->media_type;
            if (($input['media_type'] ?? $type) !== $type || ($type === 'image' && isset($input['video_url']))
                || ($type === 'video' && isset($input['image']))) {
                throw ValidationException::withMessages(['media_type' => 'The media type of an existing item cannot be changed.']);
            }

            $previous = $item->media_reference;
            $item->fill(Arr::only($input, self::METADATA));
            if (isset($input['image']) || isset($input['video_url'])) {
                $item->media_reference = $this->newMedia($profile, $input);
            }
            abort_unless($item->save(), 500, 'The portfolio item could not be saved.');
            if ($previous !== $item->media_reference && $type === 'image') {
                $profile->getConnection()->afterCommit(function () use ($previous): void {
                    try {
                        $this->removeUnreferenced($previous);
                    } catch (FilesystemException) {
                        Log::warning('Portfolio image removal will be retried by reconciliation.');
                    }
                });
            }

            return $item->setRelation('providerProfile', $profile);
        });
    }

    public function delete(User $owner, string $id): void
    {
        $owner->getConnection()->transaction(function () use ($owner, $id): void {
            $profile = ProviderProfile::lockOperationalFor($owner);
            $item = $this->ownedItem($owner, $profile, $id);
            abort_unless($item->delete(), 500, 'The portfolio item could not be removed.');
        });
    }

    private function ownedItem(User $owner, ProviderProfile $profile, string $id): ProviderPortfolioItem
    {
        $item = $profile->portfolioItems()->lockForUpdate()->findOrFail($id);
        abort_unless($owner->can('mutate', [$item, $profile]), 404);
        $managed = $item->media_type === 'image'
            ? self::isManagedImage($item)
            : str_starts_with($item->media_reference, self::VIDEO_PREFIX);
        abort_unless($managed, 409, 'Legacy portfolio records are read-only.');

        return $item;
    }

    public static function isManagedImage(ProviderPortfolioItem $item): bool
    {
        return $item->media_type === 'image'
            && self::imageOwner($item->media_reference) === (string) $item->provider_profile_id;
    }

    public static function videoUrl(ProviderPortfolioItem $item): ?string
    {
        $reference = $item->media_reference;
        if (str_starts_with($reference, self::VIDEO_PREFIX)) {
            $reference = substr($reference, strlen(self::VIDEO_PREFIX));
        }

        return self::canonicalVideo($reference);
    }

    public static function canonicalVideo(string $url): ?string
    {
        $parts = filter_var($url, FILTER_VALIDATE_URL) ? parse_url($url) : false;
        if (! $parts || strtolower($parts['scheme'] ?? '') !== 'https'
            || array_diff(array_keys($parts), ['scheme', 'host', 'path', 'query']) !== []) {
            return null;
        }
        $host = strtolower($parts['host'] ?? '');
        $path = $parts['path'] ?? '';

        if ($host === 'youtu.be' && preg_match('~\A/([A-Za-z0-9_-]{11})\z~', $path, $match)) {
            return 'https://www.youtube.com/watch?v='.$match[1];
        }
        if (in_array($host, ['youtube.com', 'www.youtube.com', 'm.youtube.com'], true)) {
            if ($path === '/watch' && preg_match_all('~(?:^|&)v=([^&]*)~', $parts['query'] ?? '', $values) === 1
                && preg_match('~\A[A-Za-z0-9_-]{11}\z~', $values[1][0])) {
                return 'https://www.youtube.com/watch?v='.$values[1][0];
            }
            if (preg_match('~\A/(?:shorts|embed)/([A-Za-z0-9_-]{11})\z~', $path, $match)) {
                return 'https://www.youtube.com/watch?v='.$match[1];
            }
        }
        if (in_array($host, ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'], true)
            && preg_match($host === 'player.vimeo.com' ? '~\A/video/([1-9][0-9]{0,11})\z~' : '~\A/([1-9][0-9]{0,11})\z~', $path, $match)) {
            return 'https://vimeo.com/'.$match[1];
        }

        return null;
    }

    public function publicImage(string $slug, string $id): array
    {
        return (new ProviderProfile)->getConnection()->transaction(function () use ($slug, $id): array {
            $profile = ProviderProfile::query()->where('slug', $slug)->sharedLock()->firstOrFail();
            $account = $profile->user()->sharedLock()->first();
            abort_unless($profile->isOperationalFor($account), 404);
            $item = $profile->portfolioItems()->sharedLock()->findOrFail($id);
            abort_unless(self::isManagedImage($item), 404);

            $key = $item->media_reference;
            try {
                $stream = $this->disk()->readStream($key);
                abort_unless(is_resource($stream), 404);
                try {
                    $bytes = stream_get_contents($stream, ProviderImageStorage::MAX_KIB * 1024 + 1);
                } finally {
                    fclose($stream);
                }
            } catch (FilesystemException) {
                abort(404);
            }
            $mime = self::IMAGE_TYPES[pathinfo($key, PATHINFO_EXTENSION)];
            abort_unless(is_string($bytes) && strlen($bytes) <= ProviderImageStorage::MAX_KIB * 1024
                && (@getimagesizefromstring($bytes)['mime'] ?? null) === $mime, 404);

            return [$bytes, $mime];
        });
    }

    public function reconcile(): int
    {
        $cutoff = now()->timestamp - config('provider.evidence.orphan_grace_seconds');
        $removed = 0;
        try {
            foreach ($this->disk()->getDriver()->listContents(self::IMAGE_PREFIX, true) as $file) {
                if ($file instanceof FileAttributes && $file->lastModified() !== null && $file->lastModified() <= $cutoff
                    && $this->removeUnreferenced($file->path())) {
                    $removed++;
                }
            }
        } catch (FilesystemException) {
            throw new RuntimeException('Portfolio image reconciliation failed.');
        }

        return $removed;
    }

    private function newMedia(ProviderProfile $profile, array $input): string
    {
        if (isset($input['video_url'])) {
            $url = self::canonicalVideo($input['video_url']);
            if ($url === null) {
                throw ValidationException::withMessages(['video_url' => 'Use a supported YouTube or Vimeo video URL.']);
            }

            return self::VIDEO_PREFIX.$url;
        }

        $image = $this->images->normalize($input['image']);
        $key = self::IMAGE_PREFIX.'/'.$profile->id.'/'.Str::lower((string) Str::ulid()).'.'.$image['extension'];
        try {
            abort_unless($this->disk()->put($key, $image['bytes']), 503, 'Portfolio storage is temporarily unavailable.');
        } catch (FilesystemException) {
            abort(503, 'Portfolio storage is temporarily unavailable.');
        }

        return $key;
    }

    private function removeUnreferenced(string $key): bool
    {
        $id = self::imageOwner($key);
        if ($id === null) {
            return false;
        }

        return (new ProviderProfile)->getConnection()->transaction(function () use ($id, $key): bool {
            $profile = ProviderProfile::withTrashed()->lockForUpdate()->find($id);
            $referenced = $profile?->portfolioItems()->withTrashed()->where('media_reference', $key)->exists() ?? false;

            return ! $referenced && $this->disk()->exists($key) && $this->disk()->delete($key);
        });
    }

    private static function imageOwner(string $key): ?string
    {
        return preg_match('~\A'.self::IMAGE_PREFIX.'/([1-9][0-9]{0,19})/[0-9a-hjkmnp-tv-z]{26}\.(jpg|png|webp)\z~', $key, $match)
            ? $match[1] : null;
    }

    private function disk(): FilesystemAdapter
    {
        return Storage::disk('provider-portfolio');
    }
}
