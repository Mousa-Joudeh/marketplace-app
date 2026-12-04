<?php

namespace App\Services\Provider;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

final class ProviderImageStorage
{
    public const MAX_KIB = 5120;

    private const MAX_PIXELS = 16000000;

    private const FORMATS = [
        IMAGETYPE_JPEG => ['image/jpeg', 'jpg', 'imagejpeg'],
        IMAGETYPE_PNG => ['image/png', 'png', 'imagepng'],
        IMAGETYPE_WEBP => ['image/webp', 'webp', 'imagewebp'],
    ];

    public function normalize(UploadedFile $file): array
    {
        abort_unless(extension_loaded('gd'), 503, 'Image processing is temporarily unavailable.');

        $bytes = $file->get();
        $size = is_string($bytes) && strlen($bytes) <= self::MAX_KIB * 1024 ? @getimagesizefromstring($bytes) : false;
        $format = $size ? (self::FORMATS[$size[2]] ?? null) : null;
        if ($format === null || $size[0] < 1 || $size[1] < 1 || $size[0] * $size[1] > self::MAX_PIXELS) {
            $this->invalidImage();
        }

        [$mime, $extension, $encode] = $format;
        abort_unless(function_exists($encode), 503, 'Image processing is temporarily unavailable.');

        $ignoreWarnings = ini_set('gd.jpeg_ignore_warning', '0');
        try {
            $image = @imagecreatefromstring($bytes);
        } finally {
            if ($ignoreWarnings !== false) {
                ini_set('gd.jpeg_ignore_warning', $ignoreWarnings);
            }
        }
        if (! $image || imagesx($image) !== $size[0] || imagesy($image) !== $size[1]) {
            $this->invalidImage();
        }

        imagesavealpha($image, true);
        ob_start();
        try {
            $written = @$encode($image);
            $normalized = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        if (! $written || ! $normalized || strlen($normalized) > self::MAX_KIB * 1024
            || (@getimagesizefromstring($normalized)[2] ?? null) !== $size[2]) {
            $this->invalidImage();
        }

        return ['bytes' => $normalized, 'mime_type' => $mime, 'extension' => $extension];
    }

    private function invalidImage(): never
    {
        throw ValidationException::withMessages(['file' => 'Use a valid JPEG, PNG or WebP image up to 5 MiB and 16 megapixels.']);
    }
}
