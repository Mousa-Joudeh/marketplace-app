<?php

namespace App\Http\Controllers\Provider;

use App\Actions\Provider\ReplyToProviderReview;
use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderReviewRequest;
use App\Http\Resources\Provider\ProviderReviewResource;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderReviews;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

final class ProviderReviewController extends Controller
{
    public function index(ProviderReviewRequest $request, ProviderReviews $reviews): AnonymousResourceCollection
    {
        $filters = $request->validated();
        $sort = $filters['sort'] ?? '-created_at';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $query = $reviews->published(ProviderCatalog::profile($request->user()), $filters);

        return ProviderReviewResource::collection($query->orderBy(ltrim($sort, '-'), $direction)
            ->orderBy('id', $direction)->paginate($filters['per_page'] ?? 25)->appends($filters));
    }

    public function summary(ProviderReviewRequest $request, ProviderReviews $reviews): JsonResponse
    {
        $query = $reviews->published(ProviderCatalog::profile($request->user()), $request->validated());

        return response()->json(['data' => $reviews->summary($query)]);
    }

    public function reply(ProviderReviewRequest $request, string $review, ReplyToProviderReview $reply): JsonResponse
    {
        $record = $reply->execute($request->user(), $review, $request->validated('reply'));

        return (new ProviderReviewResource($record))->response()->setStatusCode(201);
    }
}
