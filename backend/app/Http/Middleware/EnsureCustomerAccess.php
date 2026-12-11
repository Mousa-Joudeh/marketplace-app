<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnsureCustomerAccess
{
    public function handle(Request $request, Closure $next, string $mode = 'active'): Response
    {
        $user = $request->user();
        abort_unless($user?->role === 'customer' && $user->status === 'active', 403);

        if ($mode === 'session') {
            abort_unless($request->hasSession() && $request->user('web')?->is($user), 401);
        }

        return $next($request);
    }
}
