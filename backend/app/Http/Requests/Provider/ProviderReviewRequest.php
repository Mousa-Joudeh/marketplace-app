<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderReviewRequest extends FormRequest
{
    public function rules(): array
    {
        return match ($this->route()->getActionMethod()) {
            'reply' => ['reply' => ['required', 'string', 'max:2000']],
            'summary' => $this->filters(),
            default => [
                ...$this->filters(),
                ...ProviderBookingRequest::paginationRules(),
                'sort' => ['sometimes', Rule::in(['created_at', '-created_at', 'rating', '-rating'])],
            ],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            ProviderBookingRequest::validateRange($validator);
            $reply = $this->input('reply');
            if (is_string($reply) && strip_tags($reply) !== $reply) {
                $validator->errors()->add('reply', 'Enter the reply as plain text.');
            }
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }

    private function filters(): array
    {
        return [...ProviderBookingRequest::dateRules(false), 'rating' => ['sometimes', 'integer', 'between:1,5']];
    }
}
