<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\Validator;

final class ProviderBookingMessageRequest extends FormRequest
{
    public function rules(): array
    {
        return match ($this->route()->getActionMethod()) {
            'index' => ProviderBookingRequest::paginationRules(),
            'store' => [
                'client_message_id' => ['required', 'uuid', 'max:64'],
                'body' => ['required_without:attachment', 'nullable', 'string', 'max:4000'],
                'attachment' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png'])->max(10240)],
                'reply_to_message_id' => ['nullable', 'integer', 'min:1'],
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
        }];
    }
}
