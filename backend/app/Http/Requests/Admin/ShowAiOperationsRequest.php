<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\AiPerformanceQuery;
use App\Services\Admin\BookingCreationWindow;
use Illuminate\Validation\Validator;

class ShowAiOperationsRequest extends ShowAnalyticsRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'include' => ['sometimes', 'required', 'string', 'in:'.AiPerformanceQuery::INCLUDE],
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
