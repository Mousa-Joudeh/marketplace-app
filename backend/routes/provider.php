<?php

use App\Http\Controllers\Provider\ProviderAvailabilityController;
use App\Http\Controllers\Provider\ProviderCatalogController;
use App\Http\Controllers\Provider\ProviderCatalogImageController;
use App\Http\Controllers\Provider\ProviderDocumentController;
use App\Http\Controllers\Provider\ProviderOnboardingController;
use App\Http\Controllers\Provider\ProviderPortfolioController;
use App\Http\Controllers\Provider\ProviderProfileController;
use App\Http\Controllers\Provider\ProviderRegistrationController;
use App\Http\Controllers\Provider\ProviderSessionController;
use App\Http\Middleware\EnsureProviderAccess;
use App\Models\ProviderProfile;
use App\Services\Provider\ProviderCatalog;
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

    Route::middleware([EnsureProviderAccess::class.':verified', EnsureProviderAccess::class.':operational'])->group(function (): void {
        Route::get('/availability/slots', [ProviderAvailabilityController::class, 'slots'])->name('availability.slots');
        Route::get('/availability', [ProviderAvailabilityController::class, 'index'])->name('availability.index');
        Route::post('/availability', [ProviderAvailabilityController::class, 'store'])->name('availability.store');
        Route::patch('/availability/{rule}', [ProviderAvailabilityController::class, 'update'])->whereNumber('rule')->name('availability.update');
        Route::delete('/availability/{rule}', [ProviderAvailabilityController::class, 'destroy'])->whereNumber('rule')->name('availability.destroy');

        Route::prefix('catalog/{type}/{item}/images')->name('catalog.images.')->group(function (): void {
            Route::get('/', [ProviderCatalogImageController::class, 'index'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber('item')->name('index');
            Route::post('/', [ProviderCatalogImageController::class, 'store'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber('item')->name('store');
            Route::get('/{image}', [ProviderCatalogImageController::class, 'show'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber(['item', 'image'])->name('show');
            Route::patch('/{image}', [ProviderCatalogImageController::class, 'update'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber(['item', 'image'])->name('update');
            Route::delete('/{image}', [ProviderCatalogImageController::class, 'destroy'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber(['item', 'image'])->name('destroy');
        });

        Route::put('/{type}/{item}/equipment', [ProviderCatalogController::class, 'replace'])
            ->whereIn('type', ['spaces', 'services'])->whereNumber('item')->name('catalog.equipment.replace');
        Route::put('/{type}/{item}/items', [ProviderCatalogController::class, 'replace'])
            ->where('type', 'packages')->whereNumber('item')->name('catalog.items.replace');
        Route::get('/{type}', [ProviderCatalogController::class, 'index'])->whereIn('type', ProviderCatalog::TYPES)->name('catalog.index');
        Route::post('/{type}', [ProviderCatalogController::class, 'store'])->whereIn('type', ProviderCatalog::TYPES)->name('catalog.store');
        Route::get('/{type}/{item}', [ProviderCatalogController::class, 'show'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber('item')->name('catalog.show');
        Route::patch('/{type}/{item}', [ProviderCatalogController::class, 'update'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber('item')->name('catalog.update');
        Route::delete('/{type}/{item}', [ProviderCatalogController::class, 'destroy'])->whereIn('type', ProviderCatalog::TYPES)->whereNumber('item')->name('catalog.destroy');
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
