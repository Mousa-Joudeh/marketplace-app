<?php

use App\Http\Controllers\Customer\AccountController;
use App\Http\Controllers\Customer\AccountPrivacyController;
use App\Http\Controllers\Customer\AvailabilityController;
use App\Http\Controllers\Customer\BookingController;
use App\Http\Controllers\Customer\BookingDeliveryController;
use App\Http\Controllers\Customer\BookingLifecycleController;
use App\Http\Controllers\Customer\BookingMessageController;
use App\Http\Controllers\Customer\BookingQuoteController;
use App\Http\Controllers\Customer\MarketplaceController;
use App\Http\Controllers\Customer\ProjectAssetController;
use App\Http\Controllers\Customer\ProjectController;
use App\Http\Controllers\Customer\ReviewController;
use App\Http\Controllers\Customer\StripePaymentController;
use App\Http\Controllers\Customer\TrialAiController;
use App\Http\Controllers\Customer\VerificationController;
use App\Http\Controllers\Customer\WorkspaceController;
use App\Http\Controllers\Provider\ProviderSessionController;
use App\Http\Middleware\EnsureCustomerAccess;
use App\Http\Requests\Customer\FavoriteRequest;
use App\Services\Catalog\PublicCatalog;
use Illuminate\Support\Facades\Route;

Route::prefix('customer')->name('customer.')
    ->middleware(['auth:sanctum', EnsureCustomerAccess::class])->group(function (): void {
        Route::get('me', [AccountController::class, 'show'])->name('me');
        Route::patch('me', [AccountController::class, 'update'])->name('account.update');
        Route::middleware([EnsureCustomerAccess::class.':session', 'password.confirm'])->group(function (): void {
            Route::post('account/email/change', [AccountController::class, 'requestEmail'])
                ->middleware('throttle:3,60,customer-email-change')->name('account.email.request');
            Route::post('account/email/confirm', [AccountController::class, 'confirmEmail'])
                ->middleware('throttle:5,15,customer-email-confirm')->name('account.email.confirm');
            Route::post('privacy/{type}', [AccountPrivacyController::class, 'store'])
                ->whereIn('type', ['export', 'deletion'])->name('privacy.request');
            Route::get('privacy/export', [AccountPrivacyController::class, 'export'])->name('privacy.export');
        });
        Route::get('privacy', [AccountPrivacyController::class, 'show'])->name('privacy.show');
        Route::post('email/verification-notification', [VerificationController::class, 'resend'])
            ->middleware('throttle:customer-verification-resend')->name('verification.send');
        Route::get('sessions', [ProviderSessionController::class, 'index'])
            ->middleware(EnsureCustomerAccess::class.':session')->name('sessions.index');
        Route::delete('sessions/{session}', [ProviderSessionController::class, 'destroy'])
            ->where('session', '[A-Za-z0-9_-]{1,1024}')
            ->middleware([EnsureCustomerAccess::class.':session', 'password.confirm'])->name('sessions.destroy');

        Route::post('quotes/{type}/{slug}', BookingQuoteController::class)
            ->whereIn('type', array_keys(PublicCatalog::TYPES))->where('slug', '[^/]{1,255}')
            ->middleware('throttle:15,1,customer-quote')->name('quotes.store');

        Route::get('ai/trial', [TrialAiController::class, 'status'])->name('ai.trial');
        Route::get('ai/sessions', [TrialAiController::class, 'index'])->name('ai.sessions.index');
        Route::get('ai/sessions/{session}', [TrialAiController::class, 'show'])->whereNumber('session')->name('ai.sessions.show');
        Route::patch('ai/sessions/{session}/feedback', [TrialAiController::class, 'feedback'])->whereNumber('session')->name('ai.sessions.feedback');

        Route::get('activity', [WorkspaceController::class, 'activity'])->name('activity');
        Route::get('favorites', [WorkspaceController::class, 'favorites'])->name('favorites.index');
        Route::put('favorites/{type}/{listing}', [WorkspaceController::class, 'saveFavorite'])
            ->whereIn('type', array_keys(FavoriteRequest::TARGETS))->whereNumber('listing')->name('favorites.save');
        Route::delete('favorites/{type}/{listing}', [WorkspaceController::class, 'removeFavorite'])
            ->whereIn('type', array_keys(FavoriteRequest::TARGETS))->whereNumber('listing')->name('favorites.remove');

        Route::prefix('projects')->name('projects.')->group(function (): void {
            Route::get('/', [ProjectController::class, 'index'])->name('index');
            Route::post('/', [ProjectController::class, 'store'])->name('store');
            Route::get('templates', [ProjectController::class, 'templates'])->name('templates');
            Route::prefix('{project}')->where(['project' => '[0-9]+'])->group(function (): void {
                Route::get('/', [ProjectController::class, 'show'])->name('show');
                Route::patch('/', [ProjectController::class, 'update'])->name('update');
                Route::delete('/', [ProjectController::class, 'destroy'])->name('destroy');
                Route::post('duplicate', [ProjectController::class, 'duplicate'])->name('duplicate');
                Route::patch('planning', [ProjectController::class, 'planning'])->name('planning');
                Route::put('bookings/{booking}', [ProjectController::class, 'linkBooking'])->whereNumber('booking')->name('bookings.link');
                Route::delete('bookings/{booking}', [ProjectController::class, 'unlinkBooking'])->whereNumber('booking')->name('bookings.unlink');
                Route::get('assets', [ProjectAssetController::class, 'index'])->name('assets.index');
                Route::post('assets', [ProjectAssetController::class, 'store'])->middleware('throttle:10,1')->name('assets.store');
                Route::get('assets/{asset}/file', [ProjectAssetController::class, 'download'])->whereNumber('asset')->name('assets.download');
                Route::delete('assets/{asset}', [ProjectAssetController::class, 'destroy'])->whereNumber('asset')->name('assets.destroy');
                Route::put('assets/{asset}/share/{booking}', [ProjectAssetController::class, 'share'])->whereNumber(['asset', 'booking'])->name('assets.share');
                Route::delete('assets/{asset}/share/{booking}', [ProjectAssetController::class, 'unshare'])->whereNumber(['asset', 'booking'])->name('assets.unshare');
            });
        });

        Route::prefix('bookings')->name('bookings.')->group(function (): void {
            Route::post('{type}/{slug}', [BookingQuoteController::class, 'store'])
                ->whereIn('type', array_keys(PublicCatalog::TYPES))->where('slug', '[^/]{1,255}')
                ->middleware('throttle:15,1,customer-booking')->name('store');
            Route::get('/', [BookingController::class, 'index'])->name('index');
            Route::prefix('{booking}')->where(['booking' => '[0-9]+'])->group(function (): void {
                Route::get('/', [BookingController::class, 'show'])->name('show');
                Route::post('withdraw', [BookingLifecycleController::class, 'withdraw'])->name('withdraw');
                Route::post('cancellation-request', [BookingLifecycleController::class, 'requestCancellation'])->name('cancellation-request');
                Route::post('complete', [BookingLifecycleController::class, 'complete'])->name('complete');
                Route::post('deliveries/{delivery}/review', [BookingLifecycleController::class, 'review'])
                    ->whereNumber('delivery')->name('deliveries.review');
                Route::get('review', [ReviewController::class, 'show'])->name('review.show');
                Route::post('review', [ReviewController::class, 'store'])->middleware('throttle:5,1,customer-review')->name('review.store');
                Route::get('review/media/{image}', [ReviewController::class, 'ownedMedia'])
                    ->where('image', '[0-9a-z]{26}')->name('review.media');
                Route::get('items', [BookingController::class, 'items'])->name('items');
                Route::get('payments', [BookingController::class, 'payments'])->name('payments');
                Route::post('payments/stripe', [StripePaymentController::class, 'store'])
                    ->middleware('throttle:10,1,customer-stripe')->name('payments.stripe');
                Route::get('payments/{payment}/stripe', [StripePaymentController::class, 'show'])
                    ->whereNumber('payment')->middleware('throttle:30,1,customer-stripe-receipt')->name('payments.stripe.show');
                Route::get('messages', [BookingMessageController::class, 'index'])->name('messages.index');
                Route::post('messages', [BookingMessageController::class, 'store'])->middleware('throttle:30,1')->name('messages.store');
                Route::patch('messages/{message}/read', [BookingMessageController::class, 'markRead'])->whereNumber('message')->name('messages.read');
                Route::get('messages/{message}/attachment', [BookingMessageController::class, 'attachment'])->whereNumber('message')->name('messages.attachment');
                Route::get('deliveries', [BookingDeliveryController::class, 'index'])->name('deliveries.index');
                Route::get('deliveries/{delivery}', [BookingDeliveryController::class, 'show'])->whereNumber('delivery')->name('deliveries.show');
                Route::get('deliveries/{delivery}/file', [BookingDeliveryController::class, 'download'])->whereNumber('delivery')->name('deliveries.download');
            });
        });
    });

Route::prefix('marketplace')->name('marketplace.')->group(function (): void {
    Route::get('listings/{type}/{slug}/availability', AvailabilityController::class)
        ->whereIn('type', array_keys(PublicCatalog::TYPES))->where('slug', '[^/]{1,255}')
        ->middleware('throttle:30,1,marketplace-availability')->name('availability');
    Route::get('listings/{type}/{slug}/reviews', [MarketplaceController::class, 'listingReviews'])
        ->whereIn('type', array_keys(PublicCatalog::TYPES))->where('slug', '[^/]{1,255}')->name('listing.reviews');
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
