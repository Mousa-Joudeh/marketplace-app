<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class BookingLifecycleRequest extends FormRequest
{
    public function rules(): array
    {
        return $this->routeIs('customer.bookings.deliveries.review')
            ? ['decision' => ['required', Rule::in(['approved', 'revision_requested'])]]
            : [];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request contains unsupported fields.');
            }
        }];
    }
}
