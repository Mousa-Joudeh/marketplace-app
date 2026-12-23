<?php

use App\Http\Controllers\Admin\AdminInsightsController;
use App\Http\Controllers\Admin\AiOperationsController;
use App\Http\Controllers\Admin\AnalyticsController;
use App\Http\Controllers\Admin\BatchAnalyticsController;
use App\Http\Controllers\Admin\BookingController;
use App\Http\Controllers\Admin\CatalogController;
use App\Http\Controllers\Admin\CategoryController;
use App\Http\Controllers\Admin\CurrentAdminController;
use App\Http\Controllers\Admin\CustomerPrivacyController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\DashboardPreferencesController;
use App\Http\Controllers\Admin\DashboardRegistryController;
use App\Http\Controllers\Admin\MarketplaceActivityController;
use App\Http\Controllers\Admin\MarketplaceAnalyticsController;
use App\Http\Controllers\Admin\PaymentController;
use App\Http\Controllers\Admin\ProviderApplicationController;
use App\Http\Controllers\Admin\ProviderController;
use App\Http\Controllers\Admin\ReviewController;
use App\Http\Controllers\Admin\SearchController;
use App\Http\Controllers\Admin\UserController;
use App\Http\Controllers\Admin\WorkQueueController;
use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Controllers\Customer\StripePaymentController;
use App\Http\Resources\CurrentUserResource;
use App\Models\ProviderProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return new CurrentUserResource($request->user());
})->middleware(['auth:sanctum', EnsureAccountIsActive::class]);

require __DIR__.'/provider.php';
require __DIR__.'/customer.php';
Route::post('/stripe/test-webhook', [StripePaymentController::class, 'webhook'])
    ->name('stripe.test-webhook');

Route::prefix('admin')->middleware(['auth:sanctum', EnsureAccountIsActive::class, 'can:access-admin'])->group(function () {
    Route::get('/activity', MarketplaceActivityController::class)->name('admin.activity');
    Route::get('/audit-log', MarketplaceActivityController::class)->name('admin.audit-log');
    Route::get('/search', SearchController::class)->name('admin.search');
    Route::get('/me', CurrentAdminController::class)->name('admin.me');
    Route::get('/dashboard', DashboardController::class)->name('admin.dashboard');
    Route::get('/dashboard/preferences', [DashboardPreferencesController::class, 'show'])->name('admin.dashboard.preferences.show');
    Route::put('/dashboard/preferences', [DashboardPreferencesController::class, 'update'])->name('admin.dashboard.preferences.update');
    Route::get('/dashboard/registry', DashboardRegistryController::class)->name('admin.dashboard.registry');
    Route::get('/providers', [ProviderController::class, 'index'])->name('admin.providers.index');
    Route::get('/providers/{provider}', [ProviderController::class, 'show'])
        ->whereNumber('provider')
        ->name('admin.providers.show');
    Route::patch('/providers/{provider}/approval', [ProviderController::class, 'review'])
        ->whereNumber('provider')
        ->name('admin.providers.review');
    Route::get('/providers/{provider}/application', [ProviderApplicationController::class, 'show'])
        ->whereNumber('provider')
        ->name('admin.providers.application.show');
    Route::get('/providers/{provider}/application/{revision}/documents/{document}', [ProviderApplicationController::class, 'download'])
        ->whereNumber('provider')
        ->where('revision', '[1-9][0-9]{0,9}')
        ->whereIn('document', ProviderProfile::DOCUMENT_TYPES)
        ->name('admin.providers.application.documents.show');
    Route::get('/categories', [CategoryController::class, 'index'])->name('admin.categories.index');
    Route::get('/categories/{category}', [CategoryController::class, 'show'])
        ->whereNumber('category')
        ->name('admin.categories.show');
    Route::post('/categories', [CategoryController::class, 'store'])->name('admin.categories.store');
    Route::patch('/categories/{category}', [CategoryController::class, 'update'])
        ->whereNumber('category')
        ->name('admin.categories.update');
    Route::delete('/categories/{category}', [CategoryController::class, 'destroy'])
        ->whereNumber('category')
        ->name('admin.categories.destroy');
    Route::get('/catalog/{type}', [CatalogController::class, 'index'])
        ->whereIn('type', array_keys(CatalogController::MODELS))
        ->name('admin.catalog.index');
    Route::get('/catalog/{type}/{item}', [CatalogController::class, 'show'])
        ->whereIn('type', array_keys(CatalogController::MODELS))
        ->whereNumber('item')
        ->name('admin.catalog.show');
    Route::get('/catalog/{type}/{item}/images/{image}', [CatalogController::class, 'image'])
        ->whereIn('type', array_keys(CatalogController::MODELS))
        ->whereNumber(['item', 'image'])
        ->name('admin.catalog.image');
    Route::patch('/catalog/{type}/{item}/status', [CatalogController::class, 'updateStatus'])
        ->whereIn('type', array_keys(CatalogController::MODELS))
        ->whereNumber('item')
        ->name('admin.catalog.update-status');
    Route::get('/customer-privacy', [CustomerPrivacyController::class, 'index'])->name('admin.customer-privacy.index');
    Route::patch('/customer-privacy/{customer}/{type}', [CustomerPrivacyController::class, 'decide'])
        ->whereNumber('customer')->whereIn('type', ['export', 'deletion'])->name('admin.customer-privacy.decide');
    Route::get('/users', [UserController::class, 'index'])->name('admin.users.index');
    Route::get('/users/{user}', [UserController::class, 'show'])
        ->whereNumber('user')
        ->name('admin.users.show');
    Route::patch('/users/{user}/status', [UserController::class, 'updateStatus'])
        ->whereNumber('user')
        ->name('admin.users.update-status');
    Route::get('/bookings', [BookingController::class, 'index'])->name('admin.bookings.index');
    Route::get('/bookings/{booking}', [BookingController::class, 'show'])
        ->whereNumber('booking')
        ->name('admin.bookings.show');
    Route::post('/bookings/{booking}/cancellation', [BookingController::class, 'cancellation'])
        ->whereNumber('booking')->name('admin.bookings.cancellation');
    Route::get('/payments', [PaymentController::class, 'index'])->name('admin.payments.index');
    Route::get('/payments/{payment}', [PaymentController::class, 'show'])
        ->whereNumber('payment')
        ->name('admin.payments.show');
    Route::get('/reviews', [ReviewController::class, 'index'])->name('admin.reviews.index');
    Route::get('/reviews/{review}', [ReviewController::class, 'show'])
        ->whereNumber('review')
        ->name('admin.reviews.show');
    Route::patch('/reviews/{review}/status', [ReviewController::class, 'updateStatus'])
        ->whereNumber('review')
        ->name('admin.reviews.update-status');
    Route::get('/work-queue', WorkQueueController::class)->name('admin.work-queue');
    Route::get('/analytics', AnalyticsController::class)->name('admin.analytics');
    Route::get('/analytics/batch', BatchAnalyticsController::class)->name('admin.analytics.batch');
    Route::get('/analytics/marketplace', MarketplaceAnalyticsController::class)->name('admin.analytics.marketplace');
    Route::get('/ai/insights', [AdminInsightsController::class, 'show'])->name('admin.ai.insights.show');
    Route::post('/ai/insights', AdminInsightsController::class)
        ->middleware('throttle:5,1')
        ->name('admin.ai.insights');
    Route::get('/ai/operations', AiOperationsController::class)->name('admin.ai.operations');
});
