<?php

namespace App\Http\Controllers\Provider;

use App\Services\Provider\ProviderBookingActivity;
use App\Services\Provider\ProviderBookings;
use App\Services\Provider\ProviderCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderProjectAssetController
{
    public function index(Request $request, string $booking): JsonResponse
    {
        $request->validate(['page' => ['sometimes', 'integer', 'between:1,1000']]);
        $record = ProviderBookings::find(ProviderCatalog::profile($request->user()), $booking);
        $page = $record->sharedAssets()->where('project_id', $record->project_id)->whereNotNull('shared_at')
            ->orderByDesc('shared_at')->orderByDesc('id')->paginate(20)->withQueryString()->through(fn ($asset) => [
                'id' => (string) $asset->id, 'display_name' => $asset->display_name,
                'name' => basename(str_replace('\\', '/', $asset->original_name)),
                'mime_type' => $asset->mime_type, 'size_bytes' => $asset->size_bytes,
            ]);

        return response()->json($page, 200, ['Cache-Control' => 'private, no-store']);
    }

    public function download(Request $request, ProviderBookingActivity $activity, string $booking, string $asset): StreamedResponse
    {
        return ProviderCatalog::transaction($request->user(), function ($profile) use ($request, $activity, $booking, $asset): StreamedResponse {
            $record = ProviderBookings::find($profile, $booking, lock: true);
            $file = $record->sharedAssets()->where('project_id', $record->project_id)->whereNotNull('shared_at')
                ->lockForUpdate()->findOrFail($asset);
            $key = $file->storage_key;
            $disk = Storage::disk('local');
            abort_unless(is_string($key) && preg_match('#\Acustomer-projects/'.$file->project_id.'/[0-9a-z]{26}\.(pdf|jpg|png)\z#', $key)
                && $disk->fileExists($key), 404);
            $response = $disk->download($key, basename(str_replace('\\', '/', $file->original_name)), [
                'Content-Type' => 'application/octet-stream', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
            ]);
            $activity->record('project_asset.downloaded', $file, $request->user()->id);

            return $response;
        });
    }
}
