<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderCategoryListRequest;
use App\Http\Resources\Provider\ProviderCategoryResource;
use App\Models\Category;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;

final class ProviderCategoryController extends Controller
{
    public function __invoke(ProviderCategoryListRequest $request): JsonResponse
    {
        $filters = $request->validated();
        $query = Category::query()->where('is_active', true);

        if (isset($filters['search'])) {
            $pattern = '%'.addcslashes($filters['search'], '\\%_').'%';
            $query->where(fn (Builder $category) => $category
                ->whereLike('name', $pattern)
                ->orWhereLike('slug', $pattern));
        }

        $categories = $query->orderBy('sort_order')->orderBy('id')
            ->paginate($filters['per_page'] ?? 15, ['id', 'name'])
            ->appends($filters);

        return ProviderCategoryResource::collection($categories)->response()
            ->header('Cache-Control', 'private, no-store');
    }
}
