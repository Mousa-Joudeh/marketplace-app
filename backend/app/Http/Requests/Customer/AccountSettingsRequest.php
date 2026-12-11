<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class AccountSettingsRequest extends FormRequest
{
    public function rules(): array
    {
        return match ($this->route()->getActionMethod()) {
            'requestEmail' => ['email' => ['required', 'string', 'email', 'max:255']],
            'confirmEmail' => ['token' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/']],
            default => [
                'first_name' => ['required_with:last_name', 'string', 'max:100'],
                'last_name' => ['required_with:first_name', 'string', 'max:100'],
                'city' => ['sometimes', 'nullable', 'string', 'max:100'],
                'phone' => ['sometimes', 'nullable', 'regex:/\A\+?[0-9 ()-]{7,30}\z/'],
                'locale' => ['sometimes', Rule::in(['en', 'ar'])],
                'privacy_preferences' => ['sometimes', 'array:marketing'],
                'privacy_preferences.marketing' => ['sometimes', 'boolean'],
                'notification_preferences' => ['sometimes', 'array:booking_email'],
                'notification_preferences.booking_email' => ['sometimes', 'boolean'],
            ],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            $keys = array_filter(array_keys($this->rules()), fn (string $key) => ! str_contains($key, '.'));
            if (array_diff(array_keys($this->all()), $keys)) {
                $validator->errors()->add('request', 'The request contains unsupported fields.');
            }
        }];
    }
}
