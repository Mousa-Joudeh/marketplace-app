<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnsureProviderAccess
{
    public function handle(Request $request, Closure $next, string $access = 'active'): Response
    {
        $user = $request->user();

        abort_if($user === null, 401, 'Authentication is required.');
        abort_unless($user->role === 'provider' && $user->status === 'active', 403, 'An active Provider account is required.');

        if ($access === 'verified') {
            abort_unless($user->hasVerifiedEmail(), 403, 'A verified email address is required.');
        }

        if ($access === 'operational') {
            abort_unless($user->providerProfile()->operational()->exists(), 403, 'An eligible approved Provider account is required.');
        }

        return $next($request);
    }
}
