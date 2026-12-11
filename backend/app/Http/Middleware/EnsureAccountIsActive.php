<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\AuthenticateSession;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class EnsureAccountIsActive
{
    public function handle(Request $request, Closure $next, string $mode = 'active'): Response
    {
        if ($mode === 'fortify') {
            return $this->fortify($request, $next);
        }

        abort_unless($request->user()?->status === 'active', 403, 'An active account is required.');

        return $next($request);
    }

    public static function pendingCredential(User $user): string
    {
        return hash_hmac('sha256', $user->id.'|'.$user->getAuthPassword().'|'
            .(in_array($user->role, ['customer', 'provider'], true) ? $user->getRememberToken() : ''), config('app.key'));
    }

    private function fortify(Request $request, Closure $next): Response
    {
        if ($request->routeIs('logout')) {
            return $next($request);
        }

        $user = $request->user('web');
        abort_if($user && in_array($user->role, ['customer', 'provider'], true) && $user->status !== 'active', 403, 'An active account is required.');

        if ($request->routeIs('two-factor.login.store') && $request->session()->has('login.id')) {
            return (new User)->getConnection()->transaction(function () use ($request, $next): Response {
                $account = User::query()->lockForUpdate()->find($request->session()->get('login.id'));
                $credential = $request->session()->get('login.credential');

                if ($account?->status !== 'active' || ! is_string($credential)
                    || ! hash_equals(self::pendingCredential($account), $credential)) {
                    $request->session()->forget(['login.id', 'login.remember', 'login.credential']);
                    throw ValidationException::withMessages(['code' => 'Sign in again to continue.']);
                }

                return $next($request);
            });
        }

        return $user ? app(AuthenticateSession::class)->handle($request, $next) : $next($request);
    }
}
