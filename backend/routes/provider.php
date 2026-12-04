<?php

use App\Http\Controllers\Provider\ProviderDocumentController;
use App\Http\Controllers\Provider\ProviderOnboardingController;
use App\Http\Controllers\Provider\ProviderPortfolioController;
use App\Http\Controllers\Provider\ProviderProfileController;
use App\Http\Controllers\Provider\ProviderRegistrationController;
use App\Http\Controllers\Provider\ProviderSessionController;
use App\Http\Middleware\EnsureProviderAccess;
use App\Models\ProviderProfile;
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

    Route::get('/onboarding', [ProviderOnboardingController::class, 'show'])->name('onboarding.show');
    Route::middleware(EnsureProviderAccess::class.':verified')->group(function (): void {
        Route::patch('/onboarding', [ProviderOnboardingController::class, 'update'])->name('onboarding.update');
        Route::post('/onboarding/submit', [ProviderOnboardingController::class, 'submit'])->name('onboarding.submit');
        Route::post('/onboarding/documents', [ProviderDocumentController::class, 'store'])->name('onboarding.documents.store');
        Route::delete('/onboarding/documents/{document}', [ProviderDocumentController::class, 'destroy'])
            ->whereIn('document', ProviderProfile::DOCUMENT_TYPES)
            ->name('onboarding.documents.destroy');
    });

    Route::middleware(EnsureProviderAccess::class.':operational')->prefix('profile')->name('profile.')->group(function (): void {
        Route::get('/', [ProviderProfileController::class, 'show'])->name('show');
        Route::patch('/', [ProviderProfileController::class, 'update'])->name('update');
        Route::get('/portfolio', [ProviderPortfolioController::class, 'index'])->name('portfolio.index');
        Route::post('/portfolio', [ProviderPortfolioController::class, 'store'])->name('portfolio.store');
        Route::patch('/portfolio/{item}', [ProviderPortfolioController::class, 'update'])->whereNumber('item')->name('portfolio.update');
        Route::delete('/portfolio/{item}', [ProviderPortfolioController::class, 'destroy'])->whereNumber('item')->name('portfolio.destroy');
    });
});

Route::prefix('providers/{slug}')->where(['slug' => '[^/]{1,255}'])->name('providers.')->group(function (): void {
    Route::get('/', [ProviderProfileController::class, 'publicShow'])->name('show');
    Route::get('/portfolio', [ProviderPortfolioController::class, 'publicIndex'])->name('portfolio.index');
    Route::get('/portfolio/{item}/image', [ProviderPortfolioController::class, 'image'])->whereNumber('item')->name('portfolio.image');
});
