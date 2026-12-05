<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\Validator;

final class ProviderBookingDeliveryRequest extends FormRequest
{
    public function rules(): array
    {
        return match ($this->route()->getActionMethod()) {
            'index' => ProviderBookingRequest::paginationRules(),
            'store' => [
                'title' => ['required', 'string', 'max:255'],
                'delivery_type' => ['required', Rule::in(['draft', 'final'])],
                'file' => ['required_without:external_url', 'prohibits:external_url', 'nullable', File::types(['pdf', 'jpg', 'jpeg', 'png'])->max(10240)],
                'external_url' => ['required_without:file', 'prohibits:file', 'nullable', 'url:https', 'max:2048'],
                'notes' => ['nullable', 'string', 'max:4000'],
                'booking_item_id' => ['nullable', 'integer', 'min:1'],
                'previous_delivery_id' => ['nullable', 'integer', 'min:1'],
            ],
            default => [],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
            $url = $this->input('external_url');
            if (is_string($url) && (parse_url($url, PHP_URL_USER) !== null || parse_url($url, PHP_URL_PASS) !== null)) {
                $validator->errors()->add('external_url', 'The link must not include credentials.');
            }
        }];
    }
}
