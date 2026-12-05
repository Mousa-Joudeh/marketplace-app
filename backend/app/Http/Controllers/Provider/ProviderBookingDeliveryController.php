<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderBookingDeliveryRequest;
use App\Http\Resources\Provider\ProviderBookingDeliveryResource;
use App\Services\Provider\ProviderBookingDeliveries;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderBookingDeliveryController extends Controller
{
    public function index(ProviderBookingDeliveryRequest $request, ProviderBookingDeliveries $deliveries, string $booking): AnonymousResourceCollection
    {
        return ProviderBookingDeliveryResource::collection($deliveries->listing($request->user(), $booking, $request->validated()));
    }

    public function store(ProviderBookingDeliveryRequest $request, ProviderBookingDeliveries $deliveries, string $booking): JsonResponse
    {
        $delivery = $deliveries->create($request->user(), $booking, $request->validated());

        return (new ProviderBookingDeliveryResource($delivery))->response()->setStatusCode(201);
    }

    public function show(ProviderBookingDeliveryRequest $request, ProviderBookingDeliveries $deliveries, string $booking, string $delivery): ProviderBookingDeliveryResource
    {
        return new ProviderBookingDeliveryResource($deliveries->find($request->user(), $booking, $delivery));
    }

    public function file(ProviderBookingDeliveryRequest $request, ProviderBookingDeliveries $deliveries, string $booking, string $delivery): StreamedResponse
    {
        return $deliveries->download($request->user(), $booking, $delivery);
    }
}
