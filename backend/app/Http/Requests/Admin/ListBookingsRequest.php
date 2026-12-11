<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\BookingPerformanceQuery;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class ListBookingsRequest extends FormRequest
{
    public function rules(): array
    {
        $creationBound = [
            Rule::requiredIf($this->hasAny(['created_from', 'created_before'])),
            'date_format:'.BookingCreationWindow::FILTER_FORMAT,
        ];
        $pendingBound = Rule::requiredIf($this->hasAny(['pending_scope', 'pending_as_of']));

        return [
            'search' => ['nullable', 'string', 'max:32'],
            'status' => ['sometimes', 'required', 'string', 'max:255'],
            'cancellation_state' => ['sometimes', Rule::in(['pending', 'approved', 'rejected'])],
            'provider_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'date_from' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'date_to' => [
                'sometimes',
                'required',
                'date_format:Y-m-d',
                ...($this->filled('date_from') ? ['after_or_equal:date_from'] : []),
            ],
            'created_from' => $creationBound,
            'created_before' => $creationBound,
            'pending_scope' => [$pendingBound, 'string', Rule::in([BookingPerformanceQuery::UPCOMING, BookingPerformanceQuery::PAST_START])],
            'pending_as_of' => [$pendingBound, 'date_format:'.BookingCreationWindow::FILTER_FORMAT],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty() || ! $this->hasAny(['created_from', 'created_before'])) {
                    return;
                }

                $from = CarbonImmutable::parse($this->input('created_from'));
                $until = CarbonImmutable::parse($this->input('created_before'));

                if ($until->lessThan($from)) {
                    $validator->errors()->add('created_before', 'The end must be at or after the start.');
                } elseif ($until->greaterThan($from->setTimezone(BookingCreationWindow::TIMEZONE)->startOfDay()->addDays(ShowAnalyticsRequest::MAX_DAYS))) {
                    $validator->errors()->add('created_before', 'The creation time range may not exceed '.ShowAnalyticsRequest::MAX_DAYS.' calendar days.');
                }
            },
        ];
    }
}
