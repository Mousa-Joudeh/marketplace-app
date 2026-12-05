<?php

namespace App\Services\Provider;

use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderBookingFiles
{
    private const EXTENSIONS = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png'];

    public function stage(UploadedFile $file, string $field): array
    {
        $mime = $file->getMimeType();
        $extension = self::EXTENSIONS[$mime] ?? null;
        if ($extension === null) {
            throw ValidationException::withMessages([$field => 'Unsupported file type.']);
        }

        $basename = pathinfo(str_replace('\\', '/', $file->getClientOriginalName()), PATHINFO_FILENAME);
        $name = trim(preg_replace('/[^A-Za-z0-9._ -]/', '_', $basename), ' .');
        $name = substr($name === '' ? 'file' : $name, 0, 200).'.'.$extension;
        $key = 'provider-bookings/'.Str::uuid().'.'.$extension;
        if ($this->disk()->putFileAs('provider-bookings', $file, basename($key), 'private') === false) {
            $this->discard($key);
            throw new RuntimeException('Unable to store booking file.');
        }

        return ['key' => $key, 'name' => $name, 'mime' => $mime, 'size' => $file->getSize()];
    }

    public function matches(string $stored, string $candidate): bool
    {
        $original = $this->digest($stored);

        return $original !== null && $original === $this->digest($candidate);
    }

    public function discard(string $key): void
    {
        if (! $this->disk()->delete($key)) {
            report(new RuntimeException('Unable to clean up a staged booking file.'));
        }
    }

    public function download(?string $key, ?string $name): StreamedResponse
    {
        abort_unless($this->available($key), 404);

        return $this->disk()->download($key, $name ?? 'file', [
            'Content-Type' => 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function available(?string $key): bool
    {
        return $key !== null && preg_match('#^provider-bookings/[a-f0-9-]{36}\.(pdf|jpg|png)$#D', $key) === 1
            && $this->disk()->exists($key);
    }

    private function digest(string $key): ?string
    {
        if (! $this->available($key)) {
            return null;
        }
        $stream = $this->disk()->readStream($key);
        if (! is_resource($stream)) {
            return null;
        }
        try {
            $hash = hash_init('sha256');
            hash_update_stream($hash, $stream);

            return hash_final($hash);
        } finally {
            fclose($stream);
        }
    }

    private function disk(): FilesystemAdapter
    {
        return Storage::disk('local');
    }
}
