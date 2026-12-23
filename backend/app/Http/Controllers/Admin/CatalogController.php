<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Admin\UpdateCatalogStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ListCatalogRequest;
use App\Http\Requests\Admin\ShowAdminRecordRequest;
use App\Http\Requests\Admin\UpdateCatalogStatusRequest;
use App\Services\Admin\AdminNavigation;
use App\Services\Admin\MarketplacePerformanceQuery;
use Illuminate\Database\Eloquent\Builder;
use App\Services\Provider\ProviderCatalogImages;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CatalogController extends Controller
{
    public const MODELS = MarketplacePerformanceQuery::CATALOG_MODELS;

    private const LIST_FIELDS = ['id', 'title', 'slug', 'status', 'provider_profile_id', 'category_id', 'created_at'];

    private const RELATIONS = ['providerProfile:id,display_name', 'category:id,name,slug'];

    private const PREVIEW_TYPES = ['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp'];

    public function index(ListCatalogRequest $request, MarketplacePerformanceQuery $performance, string $type): JsonResponse
    {
        $model = self::MODELS[$type];
        $filters = $request->validated();
        $query = $model::query()->with(self::RELATIONS);
        if (isset($filters['eligibility'])) {
            $performance->eligibleListings($query);
        }

        foreach (['status' => 'status', 'provider_id' => 'provider_profile_id', 'category_id' => 'category_id'] as $filter => $column) {
            if (isset($filters[$filter])) {
                $query->where($column, $filters[$filter]);
            }
        }

        if (isset($filters['search'])) {
            $pattern = '%'.strtr($filters['search'], ['!' => '!!', '%' => '!%', '_' => '!_']).'%';

            $query->where(function (Builder $listing) use ($pattern): void {
                $listing->whereRaw("title LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("slug LIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        $fields = [...self::LIST_FIELDS, ...$this->priceFields($type)];
        $listings = $query->orderByDesc('created_at')->orderByDesc('id')->paginate(15, $fields)->appends($filters);

        return response()->json($listings);
    }

    public function show(ShowAdminRecordRequest $request, string $type, string $item): JsonResponse
    {
        $model = self::MODELS[$type];
        if ($request->isPreview()) {
            $listing = $model::query()->with(['providerProfile:id,display_name', 'category:id,name'])->findOrFail($item, [
                'id', 'title', 'status', 'provider_profile_id', 'category_id',
            ]);
            $provider = $listing->providerProfile;
            $category = $listing->category;

            return response()->json(['data' => [
                ...AdminNavigation::related($type, $listing, $listing->title),
                'status' => $listing->status,
                'related' => [
                    'provider' => $provider ? AdminNavigation::related('providers', $provider, $provider->display_name) : null,
                    'category' => $category ? AdminNavigation::related('categories', $category, $category->name) : null,
                ],
            ]])->header('Cache-Control', 'private, no-store');
        }

        $fields = [...self::LIST_FIELDS, ...$this->priceFields($type), 'description', 'updated_at', ...$this->detailFields($type)];
        $listing = $model::query()->with(self::RELATIONS)->findOrFail($item, $fields);
        $images = $listing->catalogImages()
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get(['id', 'storage_key', 'thumbnail_storage_key', 'sort_order', 'is_cover', 'alt_text', 'caption', 'width_px', 'height_px']);

        return response()->json([
            'data' => [
                ...$listing->toArray(),
                'images' => $images,
            ],
        ]);
    }

    public function updateStatus(
        UpdateCatalogStatusRequest $request,
        UpdateCatalogStatus $update,
        string $type,
        string $item,
    ): JsonResponse {
        $decision = $request->validated();
        $listing = $update->execute(
            self::MODELS[$type],
            $item,
            $request->user()->getAuthIdentifier(),
            $decision['status'],
            $decision['reason'] ?? null,
        );

        return response()->json([
            'data' => $listing->only(['id', 'status']),
        ]);
    }

    public function image(string $type, string $item, string $image): StreamedResponse
    {
        $model = self::MODELS[$type];
        $listing = $model::query()->findOrFail($item, ['id', 'provider_profile_id']);
        $record = $listing->catalogImages()->findOrFail($image, ['id', 'storage_key']);
        $path = $record->storage_key;
        $disk = Storage::disk(ProviderCatalogImages::usesManagedDisk($path, $listing->provider_profile_id) ? 'provider-catalog' : null);

        abort_unless($disk->fileExists($path), 404);

        $mediaType = $disk->mimeType($path);
        abort_unless(in_array($mediaType, self::PREVIEW_TYPES, true), 404);

        return $disk->response($path, headers: [
            'Content-Type' => $mediaType,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function priceFields(string $type): array
    {
        return match ($type) {
            'spaces' => ['hourly_rate', 'daily_rate'],
            'services' => ['price', 'pricing_unit'],
            'packages' => ['price'],
        };
    }

    private function detailFields(string $type): array
    {
        return match ($type) {
            'spaces' => [
                'address', 'city', 'district', 'capacity', 'area_sqm', 'amenities', 'house_rules',
                'min_booking_minutes', 'max_booking_minutes', 'booking_buffer_minutes',
            ],
            'services' => [
                'service_kind', 'location_mode', 'is_addon_only', 'space_id', 'deliverables', 'scope_limits',
                'client_requirements', 'estimated_duration_minutes', 'min_booking_minutes', 'max_booking_minutes',
                'booking_lead_time_hours', 'delivery_turnaround_days', 'revision_limit',
            ],
            'packages' => [
                'deliverables', 'scope_limits', 'client_requirements', 'session_duration_minutes', 'max_participants',
                'booking_lead_time_hours', 'delivery_turnaround_days', 'revision_limit', 'bookable_from', 'bookable_until',
            ],
        };
    }
}
