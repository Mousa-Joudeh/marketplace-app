<?php

namespace App\Http\Controllers\Provider;

use App\Actions\Provider\RegisterProvider;
use App\Http\Requests\Provider\RegisterProviderRequest;
use Illuminate\Http\JsonResponse;

final class ProviderRegistrationController
{
    public function __invoke(RegisterProviderRequest $request, RegisterProvider $registration): JsonResponse
    {
        $registration->execute($request->validated());

        return response()->json(['data' => [
            'approval_status' => 'draft',
            'email_verified' => false,
            'next_action' => 'sign_in',
        ]], 201);
    }
}
