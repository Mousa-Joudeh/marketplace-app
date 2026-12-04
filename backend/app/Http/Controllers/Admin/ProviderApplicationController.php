<?php

namespace App\Http\Controllers\Admin;

use App\Http\Resources\Provider\ProviderApplicationResource;
use App\Models\ProviderProfile;
use App\Services\Admin\RecordMarketplaceActivity;
use App\Services\Provider\ProviderEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderApplicationController
{
    public function show(string $provider): JsonResponse
    {
        $profile = ProviderProfile::query()->with('user:id,email_verified_at')->findOrFail($provider);
        Gate::authorize('inspectApplication', $profile);

        return (new ProviderApplicationResource($profile))->response()->header('Cache-Control', 'private, no-store');
    }

    public function download(
        Request $request,
        string $provider,
        string $revision,
        string $document,
        ProviderEvidence $evidence,
        RecordMarketplaceActivity $activity,
    ): StreamedResponse {
        abort_if($request->isMethod('HEAD'), 405, '', ['Allow' => 'GET']);

        [$bytes, $mime] = (new ProviderProfile)->getConnection()->transaction(function () use ($request, $provider, $revision, $document, $evidence, $activity): array {
            $profile = ProviderProfile::query()->lockForUpdate()->findOrFail($provider);
            Gate::authorize('inspectApplication', $profile);
            abort_unless($profile->approval_status === 'pending' && (string) $profile->application_revision === $revision, 404);

            $file = $profile->evidenceFiles()[$document] ?? null;
            $bytes = $file === null ? null : $evidence->verifiedBytes($profile, $file);
            abort_if($bytes === null, 404);
            $activity->recordEvidenceAccess($profile, $request->user()->id, $document);

            return [$bytes, $file['mime_type']];
        });

        $extension = substr($mime, strlen('image/'));

        return response()->streamDownload(static function () use ($bytes): void {
            echo $bytes;
        }, 'verification-'.$document.'.'.$extension, [
            'Content-Type' => $mime,
            'Content-Length' => (string) strlen($bytes),
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
