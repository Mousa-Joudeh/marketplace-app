<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\AvailabilityRequest;
use App\Services\Catalog\BookingQuote;
use Illuminate\Http\JsonResponse;

final class AvailabilityController
{
    public function __invoke(AvailabilityRequest $request, BookingQuote $estimates, string $type, string $slug): JsonResponse
    {
        return BookingController::privateJson(['data' => $estimates->availability($type, $slug, $request->validated())]);
    }
}
