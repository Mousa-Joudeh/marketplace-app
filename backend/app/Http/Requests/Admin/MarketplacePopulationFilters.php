<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class MarketplacePopulationFilters
{
    public static function rules(FormRequest $request, array $periodMetrics, array $snapshotMetrics = []): array
    {
        $bounds = in_array($request->input('marketplace_metric'), $periodMetrics, true)
            ? ['required', 'date_format:'.BookingCreationWindow::FILTER_FORMAT]
            : ['missing'];

        return [
            'marketplace_metric' => [
                Rule::requiredIf($request->hasAny(['period_from', 'period_before'])),
                'string',
                Rule::in([...$periodMetrics, ...$snapshotMetrics]),
            ],
            'period_from' => $bounds,
            'period_before' => $bounds,
        ];
    }

    public static function validateWindow(Validator $validator): void
    {
        $data = $validator->getData();
        if ($validator->errors()->isNotEmpty() || ! isset($data['period_from'], $data['period_before'])) {
            return;
        }

        $window = self::window($data);
        $firstDate = $window->from->setTimezone(BookingCreationWindow::TIMEZONE)->toDateString();
        $limit = ReportingPeriod::localBoundary(CarbonImmutable::parse($firstDate, 'UTC')->addDays(ShowAnalyticsRequest::MAX_DAYS));

        if ($window->until->lessThan($window->from)) {
            $validator->errors()->add('period_before', 'The end must be at or after the start.');
        } elseif ($window->until->greaterThan($limit)) {
            $validator->errors()->add('period_before', 'The period may not exceed '.ShowAnalyticsRequest::MAX_DAYS.' calendar days.');
        }
    }

    public static function window(array $filters): BookingCreationWindow
    {
        return new BookingCreationWindow(
            CarbonImmutable::parse($filters['period_from']),
            CarbonImmutable::parse($filters['period_before']),
        );
    }
}
