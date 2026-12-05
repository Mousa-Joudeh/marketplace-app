<?php

namespace App\Http\Requests\Provider;

use App\Services\Provider\ProviderActivity;
use App\Services\Provider\ProviderOperationalQueue;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderActivityRequest extends FormRequest
{
    public function rules(): array
    {
        return match ($this->route()->getActionMethod()) {
            'activity' => [
                ...ProviderBookingRequest::dateRules(false),
                'type' => ['sometimes', Rule::in(array_keys(ProviderActivity::TYPES))],
                'per_page' => ['sometimes', 'integer', 'between:1,50'],
                'cursor' => ['sometimes', 'required', 'string', 'max:256'],
            ],
            'alerts', 'queue' => ['type' => ['sometimes', Rule::in(ProviderOperationalQueue::TYPES)]],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            ProviderBookingRequest::validateRange($validator);
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
            if (isset($this->cursor) && ! $validator->errors()->has('cursor')) {
                $decoded = base64_decode(strtr($this->cursor, '-_', '+/'), true);
                $parameters = $decoded === false ? null : json_decode($decoded, true, 4);
                if (! is_string($parameters['occurred_at'] ?? null)
                    || ! preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/D', $parameters['occurred_at'])
                    || ! (is_int($parameters['id'] ?? null) || is_string($parameters['id'] ?? null))
                    || ! ctype_digit((string) $parameters['id'])
                    || ! is_bool($parameters['_pointsToNextItems'] ?? null)) {
                    $validator->errors()->add('cursor', 'The cursor is invalid.');
                }
            }
        }];
    }
}
