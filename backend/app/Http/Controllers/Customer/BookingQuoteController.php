<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\BookingQuoteRequest;
use App\Services\Catalog\BookingQuote;
use App\Http\Resources\Customer\BookingResource;
use Illuminate\Http\JsonResponse;

final class BookingQuoteController
{
    public function __invoke(BookingQuoteRequest $request, BookingQuote $quotes, string $type, string $slug): JsonResponse
    {
        return BookingController::privateJson(['data' => $quotes->quote($type, $slug, $request->validated())]);
    }

    public function store(BookingQuoteRequest $request, BookingQuote $quotes, string $type, string $slug): JsonResponse
    {
        [$booking, $created] = $quotes->create($request->user(), $type, $slug,
            $request->safe()->except('client_request_id'), strtolower($request->validated('client_request_id')));

        return BookingController::privateJson(['data' => (new BookingResource($booking->load(['providerProfile', 'project'])))->resolve($request)],
            $created ? 201 : 200);
    }
}
