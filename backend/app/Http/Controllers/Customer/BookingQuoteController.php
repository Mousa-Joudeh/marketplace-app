<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\BookingQuoteRequest;
use App\Services\Catalog\BookingQuote;
use Illuminate\Http\JsonResponse;

final class BookingQuoteController
{
    public function __invoke(BookingQuoteRequest $request, BookingQuote $quotes, string $type, string $slug): JsonResponse
    {
        return BookingController::privateJson(['data' => $quotes->quote($type, $slug, $request->validated())]);
    }
}
