<?php

namespace App\Http\Requests\Provider;

use App\Services\Provider\ProviderImageStorage;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\Validator;

final class ProviderCatalogImageRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'file' => [$this->isMethod('PATCH') ? 'sometimes' : 'required', 'required', File::types(['jpeg', 'png', 'webp'])->max(ProviderImageStorage::MAX_KIB)],
            'sort_order' => ['sometimes', 'required', 'integer', 'between:0,10000'],
            'is_cover' => ['sometimes', 'required', 'boolean'],
            'alt_text' => ['nullable', 'string', 'max:255'],
            'caption' => ['nullable', 'string', 'max:1000'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), [...array_keys($this->rules()), '_method'])) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }
}
