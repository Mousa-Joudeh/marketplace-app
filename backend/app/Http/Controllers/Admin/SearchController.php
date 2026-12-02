<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\SearchAdminRequest;
use App\Services\Admin\AdminSearchQuery;
use Illuminate\Http\JsonResponse;

class SearchController extends Controller
{
    public function __invoke(SearchAdminRequest $request, AdminSearchQuery $search): JsonResponse
    {
        $filters = $request->validated();

        return response()->json([
            'groups' => $search->search($filters['q'], $filters['types'] ?? null, (int) ($filters['limit'] ?? 4)),
        ])->header('Cache-Control', 'private, no-store');
    }
}
