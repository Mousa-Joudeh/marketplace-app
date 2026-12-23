<?php

use App\Http\Controllers\Provider\ProviderActivityController;
use App\Http\Controllers\Provider\ProviderAiController;
use App\Http\Controllers\Provider\ProviderAvailabilityController;
use App\Http\Controllers\Provider\ProviderBookingController;
use App\Http\Controllers\Provider\ProviderBookingDeliveryController;
use App\Http\Controllers\Provider\ProviderProjectAssetController;
use App\Http\Controllers\Provider\ProviderBookingMessageController;
use App\Http\Controllers\Provider\ProviderCatalogController;
use App\Http\Controllers\Provider\ProviderCatalogImageController;
use App\Http\Controllers\Provider\ProviderCategoryController;
use App\Http\Controllers\Provider\ProviderDashboardController;
use App\Http\Controllers\Provider\ProviderDocumentController;
use App\Http\Controllers\Provider\ProviderFinanceController;
use App\Http\Controllers\Provider\ProviderOnboardingController;
use App\Http\Controllers\Provider\ProviderPortfolioController;
use App\Http\Controllers\Provider\ProviderProfileController;
use App\Http\Controllers\Provider\ProviderRegistrationController;
use App\Http\Controllers\Provider\ProviderReviewController;
use App\Http\Controllers\Provider\ProviderSessionController;
use App\Http\Middleware\EnsureProviderAccess;
use App\Models\ProviderProfile;
use App\Services\Provider\ProviderAiRegistry;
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
        Route::get('/categories', ProviderCategoryController::class)->name('categories.index');

        Route::get('/reviews', [ProviderReviewController::class, 'index'])->name('reviews.index');
        Route::get('/reviews/summary', [ProviderReviewController::class, 'summary'])->name('reviews.summary');
        Route::post('/reviews/{review}/reply', [ProviderReviewController::class, 'reply'])->whereNumber('review')->name('reviews.reply');

        Route::get('/alerts', [ProviderActivityController::class, 'alerts'])->name('alerts.index');
        Route::get('/activity', [ProviderActivityController::class, 'activity'])->name('activity.index');

        Route::get('/dashboard/registry', [ProviderDashboardController::class, 'registry'])->name('dashboard.registry');
        Route::get('/dashboard', [ProviderDashboardController::class, 'show'])->name('dashboard.show');
        Route::get('/dashboard/operational-queue', [ProviderActivityController::class, 'queue'])->name('dashboard.operational-queue');
        Route::get('/analytics', [ProviderDashboardController::class, 'show'])->name('analytics.show');
        Route::get('/analytics/export', [ProviderDashboardController::class, 'export'])->name('analytics.export');

        Route::get('/ai/tools', [ProviderAiController::class, 'tools'])->name('ai.tools');
        Route::post('/ai/{tool}', [ProviderAiController::class, 'invoke'])->whereIn('tool', ProviderAiRegistry::keys())
            ->middleware('throttle:8,1,m4-provider-ai')->name('ai.invoke');

        Route::prefix('bookings')->name('bookings.')->group(function (): void {
            Route::get('/', [ProviderBookingController::class, 'index'])->name('index');
            Route::get('/export', [ProviderBookingController::class, 'export'])->name('export');

            Route::prefix('{booking}')->where(['booking' => '[0-9]+'])->group(function (): void {
                Route::get('/', [ProviderBookingController::class, 'show'])->name('show');
                Route::post('/accept', [ProviderBookingController::class, 'accept'])->name('accept');
                Route::post('/reject', [ProviderBookingController::class, 'reject'])->name('reject');

                Route::get('/messages', [ProviderBookingMessageController::class, 'index'])->name('messages.index');
                Route::post('/messages', [ProviderBookingMessageController::class, 'store'])
                    ->middleware('throttle:30,1,provider-booking-messages')->name('messages.store');
                Route::patch('/messages/{message}/read', [ProviderBookingMessageController::class, 'read'])->whereNumber('message')->name('messages.read');
                Route::get('/messages/{message}/attachment', [ProviderBookingMessageController::class, 'attachment'])->whereNumber('message')->name('messages.attachment');

                Route::get('/project-assets', [ProviderProjectAssetController::class, 'index'])->name('project-assets.index');
                Route::get('/project-assets/{asset}/file', [ProviderProjectAssetController::class, 'download'])
                    ->whereNumber('asset')->name('project-assets.download');
                Route::get('/deliveries', [ProviderBookingDeliveryController::class, 'index'])->name('deliveries.index');
                Route::post('/deliveries', [ProviderBookingDeliveryController::class, 'store'])
                    ->middleware('throttle:10,1,provider-booking-deliveries')->name('deliveries.store');
                Route::get('/deliveries/{delivery}', [ProviderBookingDeliveryController::class, 'show'])->whereNumber('delivery')->name('deliveries.show');
                Route::get('/deliveries/{delivery}/file', [ProviderBookingDeliveryController::class, 'file'])->whereNumber('delivery')->name('deliveries.file');
            });
        });

        Route::get('/finance/summary', [ProviderFinanceController::class, 'summary'])->name('finance.summary');
        Route::get('/finance/export', [ProviderFinanceController::class, 'export'])->name('finance.export');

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
