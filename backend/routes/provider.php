<?php

use App\Http\Controllers\Provider\ProviderRegistrationController;
use App\Http\Controllers\Provider\ProviderSessionController;
use App\Http\Middleware\EnsureProviderAccess;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

Route::post('/provider/register', ProviderRegistrationController::class)
    ->withoutMiddleware(EnsureFrontendRequestsAreStateful::class)
    ->middleware(['web', 'guest:web', 'throttle:provider-registration'])
    ->name('provider.register');

Route::middleware(['auth:sanctum', EnsureProviderAccess::class])->prefix('provider')->name('provider.')->group(function (): void {
    Route::get('/sessions', [ProviderSessionController::class, 'index'])->name('sessions.index');
    Route::delete('/sessions/{session}', [ProviderSessionController::class, 'destroy'])
        ->where('session', '[A-Za-z0-9_-]{1,1024}')
        ->middleware('password.confirm')
        ->name('sessions.destroy');
});
