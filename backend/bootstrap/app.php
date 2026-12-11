<?php

use Illuminate\Database\QueryException;

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\RedirectResponse;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->redirectGuestsTo(
            function (Request $request): ?string {
                if (! $request->routeIs('customer.verification.verify')) {
                    return $request->is('api/*') ? null : route('login');
                }

                abort_if($request->isMethod('HEAD'), 405, '', ['Allow' => 'GET']);
                abort_unless(URL::hasValidRelativeSignature($request), 403, 'Invalid signature.');

                $destination = config('provider.password_reset.destinations.customer');
                $origin = is_string($destination) && filter_var($destination, FILTER_VALIDATE_URL)
                    ? parse_url($destination)
                    : [];
                $host = $origin['host'] ?? null;
                $scheme = $origin['scheme'] ?? null;
                $loopback = in_array($host, ['localhost', '127.0.0.1', '[::1]'], true);
                abort_unless(
                    $host && ($origin['path'] ?? null) === '/auth/reset-password'
                    && array_diff(array_keys($origin), ['scheme', 'host', 'port', 'path']) === []
                    && ($scheme === 'https' || ($scheme === 'http' && $loopback && app()->environment('local', 'testing'))),
                    503, 'Customer sign-in is temporarily unavailable.',
                );

                $request->session()->put('customer_verification_resume', [
                    'id' => $request->route('id'),
                    'hash' => $request->route('hash'),
                    'expires' => $request->query('expires'),
                    'signature' => $request->query('signature'),
                ]);

                $port = isset($origin['port']) ? ':'.$origin['port'] : '';
                abort(new RedirectResponse($scheme.'://'.$host.$port.'/auth/login?resume=email-verification', 302, [
                    'Cache-Control' => 'private, no-store',
                    'Referrer-Policy' => 'no-referrer',
                ]));
            },
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontFlash(['token']);
        $exceptions->dontReportWhen(fn (Throwable $error): bool => $error instanceof QueryException && request()->routeIs('password.update'));
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request): bool => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
