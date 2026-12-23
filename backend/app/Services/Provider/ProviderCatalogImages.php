<?php

namespace App\Services\Provider;

use App\Models\CatalogImage;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

final class ProviderCatalogImages
{
    private const PREFIX = 'provider-catalog/v1/';
    private const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    public function __construct(
        private ProviderCatalog $catalog,
        private ProviderImageStorage $normalizer,
        private RecordMarketplaceActivity $activity,
    ) {}

    public static function isManagedKey(string $key, ?int $providerId = null): bool
    {
        return preg_match('~\Aprovider-catalog/v1/[0-9]+/[0-9a-z]{26}\.(?:jpg|png|webp)\z~', $key) === 1
            && ($providerId === null || str_starts_with($key, self::PREFIX.$providerId.'/'));
    }

    public function read(User $owner, string $type, string $item, string $id): StreamedResponse
    {
        return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $type, $item, $id): StreamedResponse {
            $listing = ProviderCatalog::find($profile, $type, $item);
            $image = $listing->catalogImages()->findOrFail($id);
            $path = $image->storage_key;
            $managed = self::usesManagedDisk($path, $profile->id);
            $disk = Storage::disk($managed ? 'provider-catalog' : null);
            abort_unless($disk->fileExists($path), 404);
            $mime = $disk->mimeType($path);
            abort_unless(in_array($mime, $managed ? self::TYPES : [...self::TYPES, 'image/avif', 'image/gif'], true), 404);
            $stream = $disk->readStream($path);
            abort_unless(is_resource($stream), 404);
            try {
                $this->activity->recordProviderOperation('catalog.image_accessed', $image, $owner->id);
            } catch (Throwable $exception) {
                fclose($stream);
                throw $exception;
            }

            return response()->stream(static function () use ($stream): void {
                try {
                    fpassthru($stream);
                } finally {
                    fclose($stream);
                }
            }, 200, [
                'Content-Type' => $mime,
                'Cache-Control' => 'private, no-store',
                'X-Content-Type-Options' => 'nosniff',
            ]);
        });
    }

    public function write(User $owner, string $type, string $item, ?string $id, array $fields): CatalogImage
    {
        $profile = ProviderCatalog::profile($owner);
        $listing = ProviderCatalog::find($profile, $type, $item);
        if ($id !== null) {
            $listing->catalogImages()->findOrFail($id);
        }

        $key = null;
        $file = $fields['file'] ?? null;
        unset($fields['file']);
        try {
            if ($file !== null) {
                $image = $this->normalizer->normalize($file);
                [$width, $height] = getimagesizefromstring($image['bytes']);
                $key = self::PREFIX.$profile->id.'/'.strtolower((string) Str::ulid()).'.'.$image['extension'];
                abort_unless(Storage::disk('provider-catalog')->put($key, $image['bytes']), 500, 'The image could not be stored.');
                $fields += ['storage_key' => $key, 'thumbnail_storage_key' => null, 'width_px' => $width, 'height_px' => $height];
            }

            return ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $type, $item, $id, $fields, $key): CatalogImage {
                $listing = ProviderCatalog::find($profile, $type, $item, true);
                $relation = $listing->catalogImages();
                $image = $id === null ? $relation->make(['sort_order' => 0]) : $relation->lockForUpdate()->findOrFail($id);
                $previous = $image->storage_key;
                abort_if($id === null && $relation->count() >= 10, 409, 'The listing already has ten images.');
                $image->fill($fields);
                if ($image->exists && ! $image->isDirty()) {
                    return $image;
                }
                if ($image->is_cover) {
                    $other = $listing->catalogImages()->where('is_cover', true);
                    if ($image->exists) {
                        $other->whereKeyNot($image->id);
                    }
                    $other->update(['is_cover' => false]);
                }

                $image->saveOrFail();
                $this->catalog->markChanged($profile, $listing, $owner->id);
                if ($key !== null && $previous !== null) {
                    DB::afterCommit(fn () => $this->remove($previous, $profile->id));
                }

                return $image->refresh();
            });
        } catch (Throwable $exception) {
            if ($key !== null) {
                $this->remove($key, $profile->id);
            }

            throw $exception;
        }
    }

    public function delete(User $owner, string $type, string $item, string $id): void
    {
        ProviderCatalog::transaction($owner, function (ProviderProfile $profile) use ($owner, $type, $item, $id): void {
            $listing = ProviderCatalog::find($profile, $type, $item, true);
            $image = $listing->catalogImages()->lockForUpdate()->findOrFail($id);
            abort_unless($image->delete(), 500);
            $this->catalog->markChanged($profile, $listing, $owner->id);
            DB::afterCommit(fn () => $this->remove($image->storage_key, $profile->id));
        });
    }

    public static function usesManagedDisk(string $path, int $providerId): bool
    {
        if (self::isManagedKey($path, $providerId)) {
            return true;
        }

        $normalized = str_replace('\\', '/', $path);
        abort_if($path === '' || $normalized !== $path || str_starts_with($path, '/')
            || preg_match('~(?:^|/)\.\.?(?:/|$)|[\x00-\x1f:]~', $path)
            || preg_match('~^(?:provider-evidence|provider-portfolio|provider-mysql|provider-catalog|catalog-media|provider-bookings|customer-projects|customer-reviews)/~i', $path),
            404);

        return false;
    }

    private function remove(string $path, int $providerId): void
    {
        if (! self::isManagedKey($path, $providerId)) {
            return;
        }
        try {
            if (Storage::disk('provider-catalog')->delete($path)) {
                return;
            }
        } catch (Throwable) {
            // The catalog transaction has its own outcome.
        }
        try {
            Log::warning('Could not remove a managed Provider catalog image.');
        } catch (Throwable) {
            error_log('Could not report managed Provider catalog image cleanup failure.');
        }
    }
}
