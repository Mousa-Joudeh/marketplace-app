<?php

use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->validateCsrfTokens(except: ['api/stripe/test-webhook']);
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
        $exceptions->report(function (Throwable $error) {
            if (request()->routeIs('password.update')) {
                Log::error('Password reset could not be completed.', ['exception_type' => $error::class]);

                return false;
            }
        });
        $exceptions->render(function (Throwable $error, Request $request) {
            if (! $request->routeIs('password.update') || $error instanceof ValidationException
                || ($error instanceof HttpExceptionInterface && $error->getStatusCode() < 500)) {
                return null;
            }

            $status = match (true) {
                $error instanceof QueryException => 503,
                $error instanceof HttpExceptionInterface => $error->getStatusCode(),
                default => 500,
            };
            $message = 'Password recovery is temporarily unavailable.';
            $headers = ['Cache-Control' => 'no-store'];

            return $request->expectsJson()
                ? response()->json(['message' => $message], $status, $headers)
                : response($message, $status, $headers);
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request): bool => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
