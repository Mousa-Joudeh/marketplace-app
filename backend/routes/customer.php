<?php

use App\Http\Controllers\Customer\AccountController;
use App\Http\Controllers\Customer\MarketplaceController;
use App\Http\Controllers\Customer\VerificationController;
use App\Http\Controllers\Provider\ProviderSessionController;
use App\Http\Middleware\EnsureCustomerAccess;
use App\Services\Catalog\PublicCatalog;
use Illuminate\Support\Facades\Route;

Route::prefix('customer')->name('customer.')
    ->middleware(['auth:sanctum', EnsureCustomerAccess::class])->group(function (): void {
        Route::get('me', [AccountController::class, 'show'])->name('me');
        Route::post('email/verification-notification', [VerificationController::class, 'resend'])
            ->middleware('throttle:customer-verification-resend')->name('verification.send');
        Route::get('sessions', [ProviderSessionController::class, 'index'])
            ->middleware(EnsureCustomerAccess::class.':session')->name('sessions.index');
        Route::delete('sessions/{session}', [ProviderSessionController::class, 'destroy'])
            ->where('session', '[A-Za-z0-9_-]{1,1024}')
            ->middleware([EnsureCustomerAccess::class.':session', 'password.confirm'])->name('sessions.destroy');
    });

Route::prefix('marketplace')->name('marketplace.')->group(function (): void {
    Route::get('categories', [MarketplaceController::class, 'categories'])->name('categories');
    Route::get('providers', [MarketplaceController::class, 'providers'])->name('providers');
    Route::get('providers/{slug}/reviews', [MarketplaceController::class, 'reviews'])
        ->where('slug', '[^/]{1,255}')->name('reviews');
    Route::get('listings/{type?}', [MarketplaceController::class, 'listings'])
        ->whereIn('type', array_keys(PublicCatalog::TYPES))->name('listings');
    Route::get('listings/{type}/{slug}', [MarketplaceController::class, 'listing'])
        ->whereIn('type', array_keys(PublicCatalog::TYPES))->where('slug', '[^/]{1,255}')->name('listing');
    Route::get('listings/{type}/{slug}/images/{image}', [MarketplaceController::class, 'image'])
        ->whereIn('type', array_keys(PublicCatalog::TYPES))->where('slug', '[^/]{1,255}')
        ->whereNumber('image')->name('image');
});
