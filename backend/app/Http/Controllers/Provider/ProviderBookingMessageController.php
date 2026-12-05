<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderBookingMessageRequest;
use App\Http\Resources\Provider\ProviderBookingMessageResource;
use App\Services\Provider\ProviderBookingMessages;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderBookingMessageController extends Controller
{
    public function index(ProviderBookingMessageRequest $request, ProviderBookingMessages $messages, string $booking): AnonymousResourceCollection
    {
        return ProviderBookingMessageResource::collection($messages->thread($request->user(), $booking, $request->validated()));
    }

    public function store(ProviderBookingMessageRequest $request, ProviderBookingMessages $messages, string $booking): JsonResponse
    {
        [$message, $created] = $messages->send($request->user(), $booking, $request->validated());

        return (new ProviderBookingMessageResource($message))->response()->setStatusCode($created ? 201 : 200);
    }

    public function read(ProviderBookingMessageRequest $request, ProviderBookingMessages $messages, string $booking, string $message): ProviderBookingMessageResource
    {
        return new ProviderBookingMessageResource($messages->markRead($request->user(), $booking, $message));
    }

    public function attachment(ProviderBookingMessageRequest $request, ProviderBookingMessages $messages, string $booking, string $message): StreamedResponse
    {
        return $messages->attachment($request->user(), $booking, $message);
    }
}
