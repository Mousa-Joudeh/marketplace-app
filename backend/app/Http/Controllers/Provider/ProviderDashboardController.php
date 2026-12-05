<?php

namespace App\Http\Controllers\Provider;

use App\Http\Controllers\Controller;
use App\Http\Requests\Provider\ProviderBookingRequest;
use App\Http\Requests\Provider\ProviderDashboardRequest;
use App\Http\Requests\Provider\ProviderFinanceRequest;
use App\Services\Provider\ProviderAnalytics;
use App\Services\Provider\ProviderBookings;
use App\Services\Provider\ProviderCatalog;
use App\Services\Provider\ProviderCsvExport;
use App\Services\Provider\ProviderDashboardRegistry;
use App\Services\Provider\ProviderFinance;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Redirector;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderDashboardController extends Controller
{
    public function registry(ProviderDashboardRequest $request, ProviderDashboardRegistry $registry): JsonResponse
    {
        return response()->json(['data' => [
            'timezone' => ProviderAnalytics::TIMEZONE,
            'limits' => ['kpis' => 8, 'charts' => 4],
            'defaults' => $registry->defaults(),
            'kpis' => $registry->kpis(),
            'charts' => $registry->charts(),
        ]]);
    }

    public function show(ProviderDashboardRequest $request, ProviderAnalytics $analytics): JsonResponse
    {
        return response()->json(['data' => $analytics->report(ProviderCatalog::profile($request->user()), $request->validated())]);
    }

    public function export(
        ProviderDashboardRequest $request,
        ProviderBookings $bookings,
        ProviderFinance $finance,
        ProviderCsvExport $export,
        ProviderBookingController $bookingController,
        ProviderFinanceController $financeController,
    ): StreamedResponse {
        $filters = $request->validated();
        $report = $filters['report'];
        unset($filters['report']);

        if ($report === 'bookings') {
            $delegate = ProviderBookingRequest::create($request->url(), 'GET', $filters);
            $this->prepareExport($delegate, $request);

            return $bookingController->export($delegate, $bookings, $export);
        }

        $delegate = ProviderFinanceRequest::create($request->url(), 'GET', $filters);
        $this->prepareExport($delegate, $request);

        return $financeController->export($delegate, $finance, $export);
    }

    private function prepareExport(FormRequest $delegate, ProviderDashboardRequest $request): void
    {
        $delegate->setUserResolver($request->getUserResolver());
        $delegate->setRouteResolver($request->getRouteResolver());
        $delegate->setContainer(app())->setRedirector(app(Redirector::class))->validateResolved();
    }
}
