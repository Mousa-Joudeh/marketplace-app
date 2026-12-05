<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderAvailabilityRequest extends FormRequest
{
    public function rules(): array
    {
        $date = ['sometimes', 'required', 'date_format:Y-m-d'];
        $type = Rule::in(['spaces', 'services', 'packages']);
        $kind = Rule::in(['weekly_open', 'extra_open', 'blocked']);
        $scope = [
            'resource_type' => ['sometimes', 'required', $type, 'required_with:resource_id'],
            'resource_id' => ['sometimes', 'required', 'integer', 'min:1', 'required_with:resource_type'],
        ];
        $window = ['from' => $date, 'until' => [...$date, 'after_or_equal:from']];
        $instant = ['nullable', 'date_format:Y-m-d\TH:i:sP'];

        return match ($this->route()->getActionMethod()) {
            'index' => [
                ...$scope, ...$window,
                'kind' => ['sometimes', 'required', $kind],
                'page' => ['sometimes', 'integer', 'between:1,10000'],
                'per_page' => ['sometimes', 'integer', 'between:1,50'],
            ],
            'slots' => [
                'resource_type' => ['required', $type],
                'resource_id' => ['required', 'integer', 'min:1'],
                'from' => ['required', 'date_format:Y-m-d'],
                'until' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
                'unit' => ['required', Rule::in(['hourly', 'daily', 'fixed'])],
                'duration_minutes' => ['required_if:unit,hourly', 'prohibited_if:unit,daily', 'integer', 'between:30,1440', 'multiple_of:30'],
            ],
            default => [
                ...($this->isMethod('POST') ? $scope : []),
                'kind' => [$this->isMethod('POST') ? 'required' : 'sometimes', 'required', $kind],
                'day_of_week' => ['nullable', 'integer', 'between:1,7'],
                'start_time' => ['nullable', 'date_format:H:i'],
                'end_time' => ['nullable', 'regex:/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$/D'],
                'effective_from' => ['nullable', 'date_format:Y-m-d'],
                'effective_until' => ['nullable', 'date_format:Y-m-d'],
                'starts_at' => $instant,
                'ends_at' => $instant,
                'reason' => ['nullable', 'string', 'max:1000'],
            ],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
            $this->requirePair($validator, 'resource_type', 'resource_id');
            $this->requirePair($validator, 'from', 'until');
        }];
    }

    private function requirePair(Validator $validator, string $first, string $second): void
    {
        if ($this->has($first) !== $this->has($second)) {
            $validator->errors()->add($first, "Supply both $first and $second.");
        }
    }
}
