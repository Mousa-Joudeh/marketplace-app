<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class AvailabilityRequest extends FormRequest
{
    public static function selectionRules(): array
    {
        return [
            'unit' => ['required', Rule::in(['hourly', 'daily', 'fixed'])],
            'participant_count' => ['required', 'integer', 'between:1,100000'],
            'add_ons' => ['sometimes', 'array', 'list', 'max:50'],
            'add_ons.*' => ['required', 'array:id,quantity'],
            'add_ons.*.id' => ['required', 'string', 'distinct:strict', 'regex:/\A(?:spaces|services|packages):[1-9][0-9]{0,19}\z/'],
            'add_ons.*.quantity' => ['required', 'integer', 'between:1,2147483647'],
        ];
    }

    public function rules(): array
    {
        return self::selectionRules() + [
            'from' => ['required', 'date_format:Y-m-d'],
            'until' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'duration_minutes' => ['required_if:unit,hourly', 'missing_unless:unit,hourly', 'integer', 'between:30,1440', 'multiple_of:30'],
        ];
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
