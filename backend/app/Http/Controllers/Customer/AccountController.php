<?php

namespace App\Http\Controllers\Customer;

use App\Http\Resources\Customer\AccountResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AccountController
{
    public function show(Request $request): JsonResponse
    {
        return (new AccountResource($request->user()))->response()->setStatusCode(200)->header('Cache-Control', 'private, no-store');
    }
}
