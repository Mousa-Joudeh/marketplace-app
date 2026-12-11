<?php

namespace App\Http\Requests\Customer;

use App\Services\Provider\ProviderImageStorage;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\Validator;

final class ReviewRequest extends FormRequest
{
    public function rules(): array
    {
        $dimension = ['sometimes', 'nullable', 'integer', 'between:1,5'];

        return [
            'rating' => ['required', 'integer', 'between:1,5'],
            'quality_rating' => $dimension,
            'communication_rating' => $dimension,
            'value_rating' => $dimension,
            'title' => ['sometimes', 'nullable', 'string', 'max:160'],
            'comment' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'is_anonymous' => ['sometimes', 'boolean'],
            'media' => ['sometimes', 'array', 'list', 'max:3'],
            'media.*' => ['required', File::types(['jpg', 'jpeg', 'png', 'webp'])->max(ProviderImageStorage::MAX_KIB)],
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
