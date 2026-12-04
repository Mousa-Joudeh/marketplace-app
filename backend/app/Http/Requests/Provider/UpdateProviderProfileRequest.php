<?php

namespace App\Http\Requests\Provider;

use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class UpdateProviderProfileRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'display_name' => ['sometimes', 'required', 'string', 'max:255'],
            'city' => ['sometimes', 'required', 'string', 'max:120'],
            'district' => ['sometimes', 'nullable', 'string', 'max:120'],
            'tagline' => ['sometimes', 'nullable', 'string', 'max:160'],
            'bio' => ['sometimes', 'nullable', 'string', 'max:4000'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            $data = $validator->getData();
            $fields = $this->rules();
            if (array_diff_key($data, $fields) !== []) {
                $validator->errors()->add('request', 'The request contains unsupported fields.');
            }
            foreach (array_intersect_key($data, $fields) as $field => $value) {
                if (is_string($value) && ProviderProfileSummary::publicText($value) === null) {
                    $validator->errors()->add($field, 'Remove direct contact details from this public field.');
                }
            }
        }];
    }
}
