<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Auth\Passwords\DatabaseTokenRepository;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Support\Timebox;
use Laravel\Fortify\Contracts\FailedPasswordResetResponse;
use Symfony\Component\HttpFoundation\Response;

final class AtomicPasswordReset
{
    public function handle(Request $request, Closure $next): Response
    {
        $input = $request->validate([
            'email' => ['bail', 'required', 'string', 'max:255', 'email'],
            'token' => ['required', 'string', 'max:255'],
            'password' => ['bail', 'required', 'string', 'max:72', function (string $attribute, string $value, Closure $fail): void {
                if (strlen($value) > 72 || str_contains($value, "\0")) {
                    $fail('The password must be at most 72 bytes and contain no null characters.');
                }
            }],
            'password_confirmation' => ['required', 'string', 'max:72'],
        ]);
        $email = Str::lower($input['email']);
        $request->merge(['email' => $email]);

        $connection = (new User)->getConnection();
        $repository = Password::broker(config('fortify.passwords'))->getRepository();
        abort_unless(
            $repository instanceof DatabaseTokenRepository && $repository->getConnection() === $connection,
            503,
            'Password recovery is temporarily unavailable.',
        );

        try {
            $response = (new Timebox)->call(
                fn () => $connection->transaction(function () use ($next, $request, $email): Response {
                    $account = User::query()->where('email', $email)->lockForUpdate()->first(['id']);
                    if ($account === null) {
                        return app(FailedPasswordResetResponse::class)->toResponse($request);
                    }

                    $result = $next($request);
                    // Laravel's routing pipeline can render a downstream exception as a response.
                    if ($result->getStatusCode() >= 400) {
                        throw new HttpResponseException($result);
                    }

                    return $result;
                }),
                config('auth.timebox_duration', 200000),
            );
        } catch (HttpResponseException $exception) {
            $response = $exception->getResponse();
        } catch (QueryException) {
            abort(503, 'Password recovery is temporarily unavailable.');
        }

        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
