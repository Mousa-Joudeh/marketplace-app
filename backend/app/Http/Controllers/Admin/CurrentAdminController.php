<?php

namespace App\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CurrentAdminController
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $profile = $user->only(['id', 'name', 'email', 'role', 'avatar_path']);
        $profile['two_factor_status'] = match (true) {
            $user->hasEnabledTwoFactorAuthentication() => 'enabled',
            $user->two_factor_secret !== null => 'pending_confirmation',
            default => 'disabled',
        };

        return response()->json($profile);
    }
}