<?php

namespace App\Http\Requests\Provider;

use App\Models\ProviderProfile;
use App\Services\Provider\ProviderImageStorage;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class StoreProviderDocumentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'type' => ['required', 'string', Rule::in(ProviderProfile::DOCUMENT_TYPES)],
            'file' => ['bail', 'required', 'file', 'max:'.ProviderImageStorage::MAX_KIB],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff_key($validator->getData(), $this->rules()) !== []) {
                $validator->errors()->add('request', 'The request contains unsupported fields.');
            }
        }];
    }
}
