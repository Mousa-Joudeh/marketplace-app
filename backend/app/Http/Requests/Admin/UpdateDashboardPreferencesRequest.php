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

        $rules[DashboardPreferenceOptions::FEATURED_KPI] = $reset
            ? ['missing']
            : ['sometimes', 'bail', 'nullable', 'string', Rule::in($preferences->eligibleFeaturedKpiIds())];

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

    public function validationData(): array
    {
        $data = parent::validationData();
        $field = DashboardPreferenceOptions::FEATURED_KPI;
        if ($this->isJson() && array_key_exists($field, $data)) {
            // Keep a literal null distinct from empty strings normalized by request middleware.
            $json = json_decode($this->getContent(), true);
            if (is_array($json) && array_key_exists($field, $json)) {
                $data[$field] = $json[$field];
            }
        }

        return $data;
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $data = $validator->getData();
                $field = DashboardPreferenceOptions::FEATURED_KPI;
                $allowed = ['revision', 'reset_to_default', ...array_keys(DashboardPreferenceOptions::LIMITS), $field];
                if (array_diff(array_keys($data), $allowed) !== []) {
                    $validator->errors()->add('preferences', 'The request contains unsupported fields.');
                }

                $featured = $data[$field] ?? null;
                if (! $validator->errors()->has($field) && ! $validator->errors()->has('kpi_ids')
                    && is_string($featured) && ! in_array($featured, $data['kpi_ids'] ?? [], true)) {
                    $validator->errors()->add($field, 'The featured KPI must belong to the selected KPIs.');
                }
            },
        ];
    }
}
