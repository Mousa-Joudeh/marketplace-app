<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\BookingPerformanceQuery;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class ShowBookingAnalyticsRequest extends ShowAnalyticsRequest
{
    public const COMPARISON = 'new_bookings_comparison';

    public function rules(): array
    {
        return [
            ...parent::rules(),
            'include' => ['sometimes', 'required', 'string', Rule::in([self::COMPARISON, BookingPerformanceQuery::INCLUDE])],
        ];
    }

    public function after(): array
    {
        return [
            ...parent::after(),
            function (Validator $validator): void {
                if ($validator->errors()->isEmpty()
                    && $this->filled('include')
                    && $this->filled('date_to')
                    && $this->input('date_to') > now(BookingCreationWindow::TIMEZONE)->toDateString()) {
                    $validator->errors()->add('date_to', 'The comparison period may not end in the future.');
                }
            },
        ];
    }
}
