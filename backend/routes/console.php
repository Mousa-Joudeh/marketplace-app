<?php

use App\Services\Provider\ProviderEvidence;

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
