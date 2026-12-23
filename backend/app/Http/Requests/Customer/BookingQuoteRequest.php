<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class BookingQuoteRequest extends FormRequest
{
    public function rules(): array
    {
        $instant = ['required', 'string', 'max:25', 'date_format:Y-m-d\TH:i:sP,Y-m-d\TH:i:s\Z'];

        return AvailabilityRequest::selectionRules() + [
            'starts_at' => $instant,
            'ends_at' => [...$instant, 'after:starts_at'],
            ...($this->routeIs('customer.bookings.store') ? ['client_request_id' => ['required', 'uuid']] : []),
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'Only the slot, pricing unit, participant count and add-ons may be supplied.');
            }
        }];
    }
}
