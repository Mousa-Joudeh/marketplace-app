<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class ProviderListRequest extends FormRequest
{
    public function validationData(): array
    {
        return $this->query();
    }

    public function rules(): array
    {
        return [
            'page' => ['sometimes', 'required', 'integer', 'between:1,1000'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
            'media_type' => ['sometimes', 'required', 'string', 'in:image,video'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff_key($validator->getData(), $this->rules()) !== []) {
                $validator->errors()->add('query', 'The query contains unsupported fields.');
            }
        }];
    }
}
