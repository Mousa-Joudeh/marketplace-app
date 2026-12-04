<?php

use App\Http\Controllers\Provider\ProviderVerificationController;
use App\Http\Middleware\EnsureProviderAccess;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::get('/email/verify/{id}/{hash}', [ProviderVerificationController::class, 'verify'])
    ->whereNumber('id')
    ->where('hash', '[a-f0-9]{40}')
    ->middleware([EnsureProviderAccess::class, 'throttle:provider-verification', 'signed:relative'])
    ->name('verification.verify');

Route::post('/email/verification-notification', [ProviderVerificationController::class, 'resend'])
    ->middleware([EnsureProviderAccess::class, 'throttle:provider-verification-resend'])
    ->name('verification.send');
