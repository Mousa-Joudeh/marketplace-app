<?php

namespace App\Http\Requests\Provider;

use App\Models\ProviderProfile;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class UpdateProviderApplicationRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'provider_type' => ['sometimes', 'required', 'string', Rule::in(['individual', 'business'])],
            'legal_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'business_legal_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'business_registration_number' => ['sometimes', 'nullable', 'string', 'max:100'],
            'business_authority_basis' => ['sometimes', 'nullable', 'string', Rule::in(ProviderProfile::AUTHORITY_BASES)],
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
