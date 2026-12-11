<?php

namespace App\Providers;

use App\Actions\Fortify\CreateNewUser;
use App\Actions\Fortify\ResetUserPassword;
use App\Actions\Fortify\UpdateUserPassword;
use App\Actions\Fortify\UpdateUserProfileInformation;
use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Responses\PasswordResetLinkRequestResponse;
use App\Models\User;
use Illuminate\Auth\Events\Login;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Fortify\Actions\RedirectIfTwoFactorAuthenticatable;
use Laravel\Fortify\Contracts\FailedPasswordResetResponse as FailedPasswordResetContract;
use Laravel\Fortify\Contracts\FailedPasswordResetLinkRequestResponse;
use Laravel\Fortify\Contracts\SuccessfulPasswordResetLinkRequestResponse;
use Laravel\Fortify\Fortify;
use Laravel\Fortify\Http\Responses\FailedPasswordResetResponse;
use LogicException;
use SensitiveParameter;

class FortifyServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(FailedPasswordResetLinkRequestResponse::class, PasswordResetLinkRequestResponse::class);
        $this->app->bind(SuccessfulPasswordResetLinkRequestResponse::class, PasswordResetLinkRequestResponse::class);
        $this->app->bind(FailedPasswordResetContract::class, fn () => new FailedPasswordResetResponse(Password::INVALID_TOKEN));
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Fortify::createUsersUsing(CreateNewUser::class);
        Fortify::updateUserProfileInformationUsing(UpdateUserProfileInformation::class);
        Fortify::updateUserPasswordsUsing(UpdateUserPassword::class);
        Fortify::resetUserPasswordsUsing(ResetUserPassword::class);
        Fortify::redirectUserForTwoFactorAuthenticationUsing(RedirectIfTwoFactorAuthenticatable::class);

        User::updating(function (User $user): void {
            if ($user->role === 'provider' && $user->isDirty('email')) {
                $user->forceFill(['email_verified_at' => null]);
            }
        });

        Fortify::authenticateUsing(function (Request $request): ?User {
            $provider = Auth::guard(config('fortify.guard'))->getProvider();
            $credentials = $request->only(Fortify::username(), 'password');
            $user = $provider->retrieveByCredentials($credentials);

            if (! $user instanceof User || $user->status !== 'active' || ! $provider->validateCredentials($user, $credentials)) {
                return null;
            }

            if (config('hashing.rehash_on_login', true)) {
                $provider->rehashPasswordIfRequired($user, $credentials);
            }

            $request->session()->put('login.credential', EnsureAccountIsActive::pendingCredential($user));

            return $user;
        });

        Event::listen(Login::class, function (Login $event): void {
            if ($event->guard !== 'web' || ! $event->user instanceof User || ! request()->hasSession()) {
                return;
            }

            request()->session()->forget('login.credential');
            request()->session()->put('password_hash_web', Auth::guard('web')->hashPasswordForCookie($event->user->getAuthPassword()));
        });

        RateLimiter::for('login', function (Request $request) {
            $throttleKey = Str::transliterate(Str::lower($request->input(Fortify::username())).'|'.$request->ip());

            return Limit::perMinute(5)->by($throttleKey);
        });

        RateLimiter::for('two-factor', function (Request $request) {
            return Limit::perMinute(5)->by($request->session()->get('login.id'));
        });

        RateLimiter::for('passkeys', function (Request $request) {
            $credentialId = $request->input('credential.id');

            return Limit::perMinute(10)->by(
                ($credentialId ?: $request->session()->getId()).'|'.$request->ip()
            );
        });

        RateLimiter::for('provider-registration', fn (Request $request) => Limit::perMinute(5)->by($request->ip()));
        RateLimiter::for('password-reset-redemption', fn (Request $request) => Limit::perMinute(10)->by($request->ip()));
        RateLimiter::for('password-reset-intake', function (Request $request): array {
            $email = $request->input('email');
            $limits = [Limit::perMinute(10)->by('ip:'.$request->ip())];
            if (is_string($email) && strlen($email) <= 255) {
                $emailKey = hash_hmac('sha256', Str::lower($email), config('app.key'));
                $limits[] = Limit::perHour(3)->by('email:'.$emailKey);
            }

            return $limits;
        });
        RateLimiter::for('provider-verification', fn (Request $request) => Limit::perMinute(6)->by($request->ip()));
        RateLimiter::for('provider-verification-resend', function (Request $request) {
            if ($request->user() === null) {
                return Limit::none();
            }

            return [
                Limit::perHour(3)->by('account:'.$request->user()->getAuthIdentifier()),
                Limit::perHour(10)->by('ip:'.$request->ip()),
            ];
        });

        RateLimiter::for('customer-verification', fn (Request $request) => Limit::perMinute(6)->by($request->ip()));
        RateLimiter::for('customer-verification-resend', fn (Request $request): array => [
            Limit::perHour(3)->by('account:'.$request->user()->getAuthIdentifier()),
            Limit::perHour(10)->by('ip:'.$request->ip()),
        ]);

        VerifyEmail::createUrlUsing(function (User $user): string {
            $customer = $user->role === 'customer';
            $origin = rtrim(config($customer ? 'provider.verification.customer_origin' : 'provider.verification.origin'), '/');
            $parts = parse_url($origin);
            $host = $parts['host'] ?? null;
            $scheme = $parts['scheme'] ?? null;
            $loopback = in_array($host, ['localhost', '127.0.0.1', '[::1]'], true);

            if (! $host || array_diff(array_keys($parts), ['scheme', 'host', 'port']) !== []
                || ($scheme !== 'https' && ! ($scheme === 'http' && $loopback && app()->environment('local', 'testing')))) {
                throw new LogicException('The Provider verification origin is invalid.');
            }

            return $origin.URL::temporarySignedRoute(
                $customer ? 'customer.verification.verify' : 'verification.verify',
                now()->addMinutes(config('provider.verification.expires')),
                ['id' => $user->getKey(), 'hash' => sha1($user->getEmailForVerification())],
                absolute: false,
            );
        });

        ResetPassword::createUrlUsing(function (User $user, #[SensitiveParameter] string $token): string {
            $path = match ($user->role) {
                'admin' => '/admin/reset-password',
                'provider' => '/provider/reset-password',
                'customer' => '/auth/reset-password',
                default => null,
            };
            $url = config('provider.password_reset.destinations.'.$user->role);
            $parts = is_string($url) && filter_var($url, FILTER_VALIDATE_URL) ? parse_url($url) : [];
            $scheme = $parts['scheme'] ?? null;
            $loopback = in_array($parts['host'] ?? null, ['localhost', '127.0.0.1', '[::1]'], true);

            if ($path === null || ($parts['path'] ?? null) !== $path
                || array_diff(array_keys($parts), ['scheme', 'host', 'port', 'path']) !== []
                || ($scheme !== 'https' && ! ($scheme === 'http' && $loopback && app()->environment('local', 'testing')))) {
                throw new LogicException('The account recovery destination is invalid.');
            }

            return $url.'#'.http_build_query(['email' => $user->email, 'token' => $token], encoding_type: PHP_QUERY_RFC3986);
        });
    }
}
