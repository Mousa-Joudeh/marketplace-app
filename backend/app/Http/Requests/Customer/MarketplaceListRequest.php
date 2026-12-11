<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class MarketplaceListRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'between:1,1000'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
            'lang' => ['sometimes', Rule::in(['en', 'ar'])],
        ] + match ($this->route()->getActionMethod()) {
            'listings' => [
                'search' => ['sometimes', 'string', 'min:1', 'max:100'],
                'category' => ['sometimes', 'string', 'min:1', 'max:255'],
                'city' => ['sometimes', 'string', 'min:1', 'max:100'],
                'provider' => ['sometimes', 'string', 'min:1', 'max:255'],
                'sort' => ['sometimes', Rule::in(['newest', 'title', '-title'])],
            ],
            'providers' => [
                'search' => ['sometimes', 'string', 'min:1', 'max:100'],
                'city' => ['sometimes', 'string', 'min:1', 'max:100'],
                'type' => ['sometimes', Rule::in(['creative', 'company'])],
                'sort' => ['sometimes', Rule::in(['name', '-name'])],
            ],
            'categories' => ['search' => ['sometimes', 'string', 'min:1', 'max:100']],
            'reviews' => ['rating' => ['sometimes', 'integer', 'between:1,5']],
            default => [],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->query()), array_keys($this->rules())) !== []) {
                $validator->errors()->add('query', 'The query contains unsupported fields.');
            }
        }];
    }
}
