<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderCatalogRequest extends FormRequest
{
    public function rules(): array
    {
        if ($this->route()->getActionMethod() === 'index') {
            return [
                'search' => ['sometimes', 'string', 'max:100'],
                'status' => ['sometimes', 'string', 'max:40'],
                'category_id' => ['sometimes', 'integer', 'min:1'],
                'sort' => ['sometimes', Rule::in(['created_at', '-created_at', 'updated_at', '-updated_at', 'title', '-title'])],
                'page' => ['sometimes', 'integer', 'between:1,10000'],
                'per_page' => ['sometimes', 'integer', 'between:1,50'],
            ];
        }

        $type = $this->route('type');
        $create = $this->isMethod('POST');
        $required = $create ? 'required' : 'sometimes';
        $money = ['numeric', 'decimal:0,3', 'max:999999999.999'];
        $minutes = ['nullable', 'integer', 'between:1,1440'];
        $text = ['nullable', 'string', 'max:5000'];
        $lead = ['nullable', 'integer', 'between:0,8760'];
        $days = ['nullable', 'integer', 'between:0,365'];
        $translations = [
            'translations' => ['sometimes', 'nullable', 'array:en,ar'],
            'translations.*' => ['required', 'array:title,description'],
            'translations.*.title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'translations.*.description' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ];

        return [
            'title' => [$required, 'required', 'string', 'max:255'],
            'category_id' => [$required, 'required', 'integer', 'min:1'],
            'description' => $text,
            ...match ($type) {
                'spaces' => [
                    ...$translations,
                    'hourly_rate' => ['nullable', ...$money, 'gt:0'],
                    'daily_rate' => ['nullable', ...$money, 'gt:0'],
                    'address' => [$required, 'required', 'string', 'max:255'],
                    'city' => [$required, 'required', 'string', 'max:120'],
                    'district' => ['nullable', 'string', 'max:120'],
                    'latitude' => ['nullable', 'numeric', 'between:-90,90', 'decimal:0,6'],
                    'longitude' => ['nullable', 'numeric', 'between:-180,180', 'decimal:0,6'],
                    'capacity' => [$required, 'required', 'integer', 'between:1,100000'],
                    'area_sqm' => ['nullable', 'numeric', 'decimal:0,2', 'gt:0', 'max:99999999.99'],
                    'amenities' => ['nullable', 'array', 'list', 'max:50'],
                    'amenities.*' => ['required', 'string', 'max:120'],
                    'house_rules' => $text,
                    'check_in_instructions' => $text,
                    'min_booking_minutes' => $minutes,
                    'max_booking_minutes' => $minutes,
                ],
                'services' => [
                    ...$translations,
                    'service_kind' => [$required, 'required', 'string', 'max:120'],
                    'location_mode' => [$required, 'required', Rule::in(['remote', 'onsite', 'customer_location'])],
                    'pricing_unit' => [$required, 'required', Rule::in(['fixed', 'hourly'])],
                    'price' => [$required, 'required', ...$money, 'gt:0'],
                    'is_addon_only' => ['sometimes', 'required', 'boolean'],
                    'space_id' => ['nullable', 'integer', 'min:1'],
                    'deliverables' => $text,
                    'scope_limits' => $text,
                    'client_requirements' => $text,
                    'estimated_duration_minutes' => $minutes,
                    'min_booking_minutes' => $minutes,
                    'max_booking_minutes' => $minutes,
                    'booking_lead_time_hours' => $lead,
                    'delivery_turnaround_days' => $days,
                    'revision_limit' => ['nullable', 'integer', 'between:0,1000'],
                ],
                'equipment' => [
                    'stock_quantity' => [$required, 'required', 'integer', 'between:0,100000'],
                    'out_of_service_quantity' => ['sometimes', 'required', 'integer', 'between:0,100000'],
                    'addon_price' => [$required, 'required', ...$money, 'min:0'],
                    'brand' => ['nullable', 'string', 'max:120'],
                    'model' => ['nullable', 'string', 'max:160'],
                    'inventory_code' => ['nullable', 'string', 'max:100'],
                    'specifications' => ['nullable', 'array', 'list', 'max:50'],
                    'specifications.*' => ['required', 'string', 'max:255'],
                    'usage_notes' => $text,
                ],
                'packages' => [
                    ...$translations,
                    'deliverables' => [$required, 'required', 'string', 'max:5000'],
                    'price' => [$required, 'required', ...$money, 'gt:0'],
                    'scope_limits' => $text,
                    'client_requirements' => $text,
                    'session_duration_minutes' => $minutes,
                    'max_participants' => ['nullable', 'integer', 'between:1,100000'],
                    'booking_lead_time_hours' => $lead,
                    'delivery_turnaround_days' => $days,
                    'revision_limit' => ['nullable', 'integer', 'between:0,1000'],
                    'bookable_from' => ['nullable', 'date_format:Y-m-d\TH:i:sP'],
                    'bookable_until' => ['nullable', 'date_format:Y-m-d\TH:i:sP'],
                    ...($create ? ProviderCatalogCompositionRequest::itemRules('packages') : []),
                ],
                default => abort(404),
            },
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), array_filter(array_keys($this->rules()), fn ($key) => ! str_contains($key, '.')))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }
}
