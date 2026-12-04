<?php

use App\Http\Controllers\Provider\ProviderVerificationController;
use App\Http\Controllers\Auth\PasswordResetLinkController;
use App\Http\Middleware\AtomicPasswordReset;
use App\Http\Middleware\EnsureProviderAccess;
use Illuminate\Support\Facades\Route;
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

Route::get('/email/verify/{id}/{hash}', [ProviderVerificationController::class, 'verify'])
    ->whereNumber('id')
    ->where('hash', '[a-f0-9]{40}')
    ->middleware([EnsureProviderAccess::class, 'throttle:provider-verification', 'signed:relative'])
    ->name('verification.verify');

Route::post('/email/verification-notification', [ProviderVerificationController::class, 'resend'])
    ->middleware([EnsureProviderAccess::class, 'throttle:provider-verification-resend'])
    ->name('verification.send');
