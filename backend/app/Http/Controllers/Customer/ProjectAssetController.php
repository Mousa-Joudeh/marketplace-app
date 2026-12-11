<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\ProjectAssetRequest;
use App\Models\ProjectAsset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

final class ProjectAssetController
{
    private const EXTENSIONS = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png'];

    private const ACCOUNT_STORAGE_BYTES = 250 * 1024 * 1024;

    public function index(Request $request, string $project): JsonResponse
    {
        $filters = BookingController::filters($request);
        $record = $request->user()->projects()->findOrFail($project);
        $assets = $record->assets()->orderByDesc('created_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString()->through($this->data(...));

        return BookingController::privateJson($assets);
    }

    public function store(ProjectAssetRequest $request, string $project): JsonResponse
    {
        $file = $request->file('file');
        $mime = $file->getMimeType();
        $extension = self::EXTENSIONS[$mime] ?? null;
        if ($extension === null) {
            throw ValidationException::withMessages(['file' => 'Unsupported file type.']);
        }
        $base = pathinfo(str_replace('\\', '/', $file->getClientOriginalName()), PATHINFO_FILENAME);
        $name = trim(preg_replace('/[^A-Za-z0-9._ -]/', '_', $base), ' .');
        $original = substr($name === '' ? 'file' : $name, 0, 200).'.'.$extension;
        $metadata = $request->safe()->only(['display_name', 'description']);
        $key = null;
        $disk = Storage::disk('local');

        try {
            $asset = DB::transaction(function () use ($request, $project, $file, $mime, $extension, $original, $metadata, $disk, &$key): ProjectAsset {
                $customer = BookingController::lockCustomer($request);
                $record = $customer->projects()->lockForUpdate()->findOrFail($project);
                abort_if($record->status === 'archived', 409, 'This project is archived.');
                $bytes = (int) ProjectAsset::withTrashed()->whereIn('project_id', $customer->projects()
                    ->withTrashed()->select('projects.id')->getQuery())->whereLike('storage_key', 'customer-projects/%')->sum('size_bytes');
                abort_if($bytes + $file->getSize() > self::ACCOUNT_STORAGE_BYTES, 409, 'Project asset storage limit reached.');

                $directory = 'customer-projects/'.$record->id;
                $filename = strtolower((string) Str::ulid()).'.'.$extension;
                $key = $directory.'/'.$filename;
                if ($disk->putFileAs($directory, $file, $filename, 'private') === false) {
                    throw new RuntimeException('Unable to store project asset.');
                }

                return $record->assets()->create($metadata + [
                    'original_name' => $original, 'storage_key' => $key,
                    'asset_type' => $extension === 'pdf' ? 'document' : 'image',
                    'mime_type' => $mime, 'size_bytes' => $file->getSize(),
                ]);
            });
        } catch (Throwable $error) {
            if ($key !== null) {
                try {
                    $disk->delete($key);
                } catch (Throwable) {
                    report(new RuntimeException('Unable to clean up a staged project asset.'));
                }
            }

            throw $error;
        }

        return BookingController::privateJson(['data' => $this->data($asset)], 201);
    }

    public function download(Request $request, string $project, string $asset): StreamedResponse
    {
        return DB::transaction(function () use ($request, $project, $asset): StreamedResponse {
            $record = BookingController::lockCustomer($request)->projects()->lockForUpdate()->findOrFail($project);
            $file = $record->assets()->lockForUpdate()->findOrFail($asset);
            $key = $this->managedKey($file);
            $disk = Storage::disk('local');
            abort_unless($key !== null && $disk->fileExists($key), 404);
            $response = $disk->download($key, $file->original_name, [
                'Content-Type' => 'application/octet-stream',
                'Cache-Control' => 'private, no-store',
                'X-Content-Type-Options' => 'nosniff',
            ]);
            BookingController::auditDownload('customer.project_asset.downloaded', $file, $request);

            return $response;
        });
    }

    public function destroy(Request $request, string $project, string $asset): Response
    {
        BookingController::validateFields($request->all(), []);
        DB::transaction(function () use ($request, $project, $asset): void {
            $record = BookingController::lockCustomer($request)->projects()->lockForUpdate()->findOrFail($project);
            $file = $record->assets()->lockForUpdate()->findOrFail($asset);
            abort_if($record->status === 'archived' || $file->shared_booking_id !== null, 409, 'This asset cannot be removed.');
            $file->deleteOrFail();
        }, 3);

        return response()->noContent();
    }

    private function managedKey(ProjectAsset $asset): ?string
    {
        $key = $asset->storage_key;
        $pattern = '#\Acustomer-projects/'.$asset->project_id.'/[0-9a-z]{26}\.(pdf|jpg|png)\z#';

        return is_string($key) && preg_match($pattern, $key) ? $key : null;
    }

    private function data(ProjectAsset $asset): array
    {
        return [
            'id' => (string) $asset->id,
            'original_name' => basename(str_replace('\\', '/', $asset->original_name)),
            ...$asset->only(['display_name', 'asset_type', 'description', 'mime_type', 'size_bytes', 'created_at']),
            'download_path' => $this->managedKey($asset) === null ? null
                : route('customer.projects.assets.download', ['project' => $asset->project_id, 'asset' => $asset->id], absolute: false),
        ];
    }
}
