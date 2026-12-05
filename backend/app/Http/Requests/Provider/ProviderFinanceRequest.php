<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderFinanceRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            ...ProviderBookingRequest::dateRules(true),
            ...($this->route()->getActionMethod() === 'export' ? ['format' => ['sometimes', Rule::in(['csv'])]] : []),
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            ProviderBookingRequest::validateRange($validator);
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }
}
