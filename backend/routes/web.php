<?php

use App\Http\Controllers\Customer\VerificationController;
use App\Http\Controllers\Provider\ProviderVerificationController;
use App\Http\Middleware\EnsureCustomerAccess;
use App\Http\Controllers\Auth\PasswordResetLinkController;
use App\Http\Middleware\AtomicPasswordReset;
use App\Http\Middleware\EnsureProviderAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Laravel\Fortify\Http\Controllers\NewPasswordController;

Route::get('/', function () {
    return view('welcome');
});

Route::post('/forgot-password', PasswordResetLinkController::class)
    ->middleware(['guest:web', 'throttle:password-reset-intake'])
    ->name('password.email');

Route::post('/reset-password', [NewPasswordController::class, 'store'])
    ->middleware(['guest:web', 'throttle:password-reset-redemption', AtomicPasswordReset::class])
    ->name('password.update');

Route::get('/customer/email/verify/{id}/{hash}', [VerificationController::class, 'verify'])
    ->whereNumber('id')
    ->where('hash', '[a-f0-9]{40}')
    ->middleware(['auth:web', EnsureCustomerAccess::class, 'throttle:customer-verification', 'signed:relative'])
    ->name('customer.verification.verify');

Route::get('/api/customer/email/verification-resume', function (Request $request): RedirectResponse {
    abort_if($request->isMethod('HEAD'), 405, '', ['Allow' => 'GET']);
    $resume = $request->session()->get('customer_verification_resume');
    abort_unless(
        is_array($resume) && is_string($resume['id'] ?? null) && ctype_digit($resume['id'])
        && is_string($resume['hash'] ?? null) && preg_match('/\A[a-f0-9]{40}\z/', $resume['hash'])
        && is_string($resume['expires'] ?? null) && ctype_digit($resume['expires'])
        && (int) $resume['expires'] >= now()->timestamp
        && is_string($resume['signature'] ?? null) && preg_match('/\A[a-f0-9]{64}\z/', $resume['signature']),
        404,
    );
    abort_unless((string) $request->user()->getKey() === $resume['id'], 403);
    $request->session()->forget('customer_verification_resume');

    return new RedirectResponse(route('customer.verification.verify', $resume, absolute: false), 302, [
        'Cache-Control' => 'private, no-store',
        'Referrer-Policy' => 'no-referrer',
    ]);
})->middleware(['auth:web', EnsureCustomerAccess::class, 'throttle:customer-verification'])
    ->name('customer.verification.resume');

Route::get('/email/verify/{id}/{hash}', [ProviderVerificationController::class, 'verify'])
    ->whereNumber('id')
    ->where('hash', '[a-f0-9]{40}')
    ->middleware([EnsureProviderAccess::class, 'throttle:provider-verification', 'signed:relative'])
    ->name('verification.verify');

Route::post('/email/verification-notification', [ProviderVerificationController::class, 'resend'])
    ->middleware([EnsureProviderAccess::class, 'throttle:provider-verification-resend'])
    ->name('verification.send');
