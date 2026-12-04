<?php

namespace App\Services\Provider;

use App\Models\ProviderProfile;
use App\Models\User;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use League\Flysystem\FilesystemException;
use League\Flysystem\FileAttributes;
use RuntimeException;

final class ProviderEvidence
{
    private const MIME_TYPES = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];

    public function __construct(private ProviderImageStorage $images) {}

    public function store(User $owner, string $type, UploadedFile $upload): array
    {
        $image = $this->images->normalize($upload);

        return $owner->getConnection()->transaction(function () use ($owner, $type, $image): array {
            $profile = ProviderProfile::lockEditableApplication($owner);
            if (! in_array($type, $profile->requiredDocuments(), true)) {
                throw ValidationException::withMessages(['type' => 'This document is not required for the application.']);
            }

            $files = $profile->evidenceFiles();
            $previous = $files[$type]['key'] ?? null;
            $key = $profile->id.'/'.Str::lower((string) Str::ulid()).'.'.$image['extension'];
            try {
                abort_unless($this->disk()->put($key, $image['bytes']), 503, 'Evidence storage is temporarily unavailable.');
            } catch (FilesystemException) {
                abort(503, 'Evidence storage is temporarily unavailable.');
            }

            $files[$type] = [
                'key' => $key,
                'mime_type' => $image['mime_type'],
                'size_bytes' => strlen($image['bytes']),
                'sha256' => hash('sha256', $image['bytes']),
                'uploaded_at' => now('UTC')->toISOString(),
            ];
            $profile->setApplicationEvidence($profile->businessAuthorityBasis(), $files);
            abort_unless($profile->save(), 500, 'The evidence could not be saved.');
            $this->retireAfterCommit($profile, [$previous]);

            return $this->documentSummary($type, $files[$type]);
        });
    }

    public function delete(User $owner, string $type): void
    {
        $owner->getConnection()->transaction(function () use ($owner, $type): void {
            $profile = ProviderProfile::lockEditableApplication($owner);
            $files = $profile->evidenceFiles();
            abort_unless(isset($files[$type]), 404);

            $previous = $files[$type]['key'];
            unset($files[$type]);
            $profile->setApplicationEvidence($profile->businessAuthorityBasis(), $files);
            abort_unless($profile->save(), 500, 'The evidence could not be removed.');
            $this->retireAfterCommit($profile, [$previous]);
        });
    }

    public function documentSummary(string $type, array $file): array
    {
        return [
            'type' => $type,
            'mime_type' => $file['mime_type'],
            'size_bytes' => $file['size_bytes'],
            'uploaded_at' => $file['uploaded_at'],
        ];
    }

    public function integrityErrors(ProviderProfile $profile): array
    {
        $errors = [];
        $files = $profile->evidenceFiles();
        foreach ($profile->requiredDocuments() as $type) {
            if (! isset($files[$type]) || $this->verifiedBytes($profile, $files[$type]) === null) {
                $errors[$type] = 'Upload a valid document for this slot.';
            }
        }

        return $errors;
    }

    public function verifiedBytes(ProviderProfile $profile, array $file): ?string
    {
        $key = $file['key'] ?? '';
        if (! $this->isManagedKey($key) || ! str_starts_with($key, $profile->id.'/')
            || self::MIME_TYPES[pathinfo($key, PATHINFO_EXTENSION)] !== ($file['mime_type'] ?? null)) {
            return null;
        }

        try {
            $stream = $this->disk()->readStream($key);
            if (! is_resource($stream)) {
                return null;
            }
            try {
                $contents = stream_get_contents($stream, ProviderImageStorage::MAX_KIB * 1024 + 1);
            } finally {
                fclose($stream);
            }
        } catch (FilesystemException) {
            return null;
        }

        if (! is_string($contents) || strlen($contents) > ProviderImageStorage::MAX_KIB * 1024
            || strlen($contents) !== ($file['size_bytes'] ?? null)
            || ! hash_equals($file['sha256'] ?? '', hash('sha256', $contents))) {
            return null;
        }

        return $contents;
    }

    public function retireAfterCommit(ProviderProfile $profile, array $keys): void
    {
        foreach (array_filter($keys) as $key) {
            $profile->getConnection()->afterCommit(function () use ($key): void {
                try {
                    $this->removeUnreferenced($key);
                } catch (FilesystemException) {
                    Log::warning('Provider evidence removal will be retried by reconciliation.');
                }
            });
        }
    }

    public function reconcile(): int
    {
        $cutoff = now()->timestamp - config('provider.evidence.orphan_grace_seconds');
        $removed = 0;

        try {
            foreach ($this->disk()->getDriver()->listContents('', true) as $entry) {
                if ($entry instanceof FileAttributes && $entry->lastModified() !== null && $entry->lastModified() <= $cutoff
                    && $this->removeUnreferenced($entry->path())) {
                    $removed++;
                }
            }
        } catch (FilesystemException) {
            throw new RuntimeException('Provider evidence reconciliation failed.');
        }

        return $removed;
    }

    private function removeUnreferenced(string $key): bool
    {
        if (! $this->isManagedKey($key)) {
            return false;
        }

        [$id] = explode('/', $key, 2);

        return (new ProviderProfile)->getConnection()->transaction(function () use ($id, $key): bool {
            $profile = ProviderProfile::withTrashed()->lockForUpdate()->find($id);
            $referenced = array_column($profile?->evidenceFiles() ?? [], 'key');
            $disk = $this->disk();

            return ! in_array($key, $referenced, true) && $disk->exists($key) && $disk->delete($key);
        });
    }

    private function isManagedKey(string $key): bool
    {
        return preg_match('~\A[1-9][0-9]{0,19}/[0-9a-hjkmnp-tv-z]{26}\.(jpg|png|webp)\z~', $key) === 1;
    }

    private function disk(): FilesystemAdapter
    {
        return Storage::disk('provider-evidence');
    }
}
