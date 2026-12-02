<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\DashboardPreferenceOptions;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdateDashboardPreferencesRequest extends FormRequest
{
    public function rules(DashboardPreferenceOptions $preferences): array
    {
        $reset = $this->boolean('reset_to_default');
        $rules = [
            'revision' => ['required', 'integer:strict', 'min:0'],
            'reset_to_default' => ['sometimes', 'boolean:strict'],
        ];

        $options = $preferences->options();
        foreach (DashboardPreferenceOptions::LIMITS as $field => $limit) {
            $rules[$field] = $reset
                ? ['missing']
                : ['present', 'array', 'list', 'min:'.$limit['min'], 'max:'.$limit['max']];
            $rules[$field.'.*'] = [
                'bail', 'required', 'string', 'distinct:strict',
                Rule::in(array_column($options[$field], 'id')),
            ];
        }

        return $rules;
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $allowed = ['revision', 'reset_to_default', ...array_keys(DashboardPreferenceOptions::LIMITS)];
                if (array_diff(array_keys($this->all()), $allowed) !== []) {
                    $validator->errors()->add('preferences', 'The request contains unsupported fields.');
                }
            },
        ];
    }
}
