<?php

use App\Http\Controllers\Provider\ProviderRegistrationController;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

Route::post('/provider/register', ProviderRegistrationController::class)
    ->withoutMiddleware(EnsureFrontendRequestsAreStateful::class)
    ->middleware(['web', 'guest:web', 'throttle:provider-registration'])
    ->name('provider.register');
