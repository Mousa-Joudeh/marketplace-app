<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProjectRequest extends FormRequest
{
    public const STATUSES = ['draft', 'in_progress', 'completed', 'archived'];

    public const TEMPLATES = [
        'production-brief-v1' => [
            'name' => 'Production brief',
            'brief' => "Project goal\n\nCreative direction\n\nDeliverables and deadlines",
            'target_channels' => [],
            'planned_deliverables' => [],
        ],
    ];

    public function rules(): array
    {
        if ($this->routeIs('customer.projects.planning')) {
            return [
                'revision' => ['required', 'integer', 'between:0,4294967294'],
                'requirements' => ['present', 'array', 'list', 'max:50'],
                'requirements.*' => ['required', 'array:id,text,done'],
                'requirements.*.id' => ['required', 'uuid', 'distinct'],
                'requirements.*.text' => ['required', 'string', 'max:255'],
                'requirements.*.done' => ['required', 'boolean'],
                'milestones' => ['present', 'array', 'list', 'max:30'],
                'milestones.*' => ['required', 'array:id,title,due_date'],
                'milestones.*.id' => ['required', 'uuid', 'distinct'],
                'milestones.*.title' => ['required', 'string', 'max:255'],
                'milestones.*.due_date' => ['required', 'date_format:Y-m-d'],
            ];
        }

        $update = $this->routeIs('customer.projects.update');
        $presence = $update ? 'sometimes' : 'required';

        return [
            'title' => [$presence, 'required', 'string', 'max:255'],
            'brief' => $update
                ? ['sometimes', 'required', 'string', 'max:10000']
                : ['required_without:template', 'string', 'max:10000'],
            'budget' => ['sometimes', 'nullable', 'numeric', 'decimal:0,3', 'between:0,999999999.999'],
            'brand_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'objective' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'target_audience' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'target_channels' => ['sometimes', 'nullable', 'array', 'list', 'max:20'],
            'target_channels.*' => ['required', 'string', 'max:100', 'distinct'],
            'planned_deliverables' => ['sometimes', 'nullable', 'array', 'list', 'max:30'],
            'planned_deliverables.*' => ['required', 'string', 'max:255'],
            'target_delivery_date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:1000-01-01'],
        ] + ($update ? ['status' => ['sometimes', Rule::in(self::STATUSES)]] : [
            'template' => ['sometimes', Rule::in(array_keys(self::TEMPLATES))],
        ]);
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request contains unsupported fields.');
            }
        }];
    }
}
