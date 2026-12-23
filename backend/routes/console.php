<?php

use App\Services\Provider\ProviderEvidence;
use App\Services\Provider\ProviderPortfolio;
use App\Models\Booking;
use App\Models\Payment;
use App\Services\StripeBookingPayments;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('provider:evidence-reconcile', function (ProviderEvidence $evidence): void {
    $this->info('Removed '.$evidence->reconcile().' unreferenced Provider evidence files.');
})->purpose('Reconcile unreferenced Provider evidence');

Schedule::command('provider:evidence-reconcile')->daily()->withoutOverlapping();

Artisan::command('provider:portfolio-reconcile', function (ProviderPortfolio $portfolio): void {
    $this->info('Removed '.$portfolio->reconcile().' unreferenced portfolio images.');
})->purpose('Reconcile unreferenced Provider portfolio images');

Schedule::command('provider:portfolio-reconcile')->daily()->withoutOverlapping();

Schedule::call(function (): void {
    Booking::query()->where('status', 'pending')->where('reference', 'like', 'req-%')
        ->where('payment_due_at', '<=', now('UTC'))
        ->update(['status' => 'expired', 'updated_at' => now('UTC')]);
})->name('expire-booking-payment-windows')->everyMinute()->withoutOverlapping();

Schedule::call(function (): void {
    if (! str_starts_with((string) config('services.stripe.test_key'), 'sk_test_')) {
        return;
    }
    Payment::query()->where('method', 'stripe')->where('transaction_type', 'refund')->where('status', 'pending')
        ->orderBy('id')->limit(25)->get()->each(function (Payment $refund): void {
            try {
                app(StripeBookingPayments::class)->sendRefund($refund);
            } catch (\Symfony\Component\HttpKernel\Exception\HttpException) {
                // The payment remains pending and can be retried on the next run.
            }
        });
})->name('reconcile-stripe-test-refunds')->everyFiveMinutes()->withoutOverlapping();
