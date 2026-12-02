<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use Illuminate\Validation\Validator;

class ShowMarketplaceAnalyticsRequest extends ShowAnalyticsRequest
{
    public function after(): array
    {
        return [
            ...parent::after(),
            function (Validator $validator): void {
                if ($validator->errors()->isEmpty()
                    && $this->filled('date_to')
                    && $this->input('date_to') > now(BookingCreationWindow::TIMEZONE)->toDateString()) {
                    $validator->errors()->add('date_to', 'The reporting period may not end in the future.');
                }
            },
        ];
    }
}
