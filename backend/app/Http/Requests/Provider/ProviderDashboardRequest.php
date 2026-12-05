<?php

namespace App\Http\Requests\Provider;

use App\Services\Provider\ProviderDashboardRegistry;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderDashboardRequest extends FormRequest
{
    public function rules(): array
    {
        $registry = app(ProviderDashboardRegistry::class);

        return match ($this->route()->getActionMethod()) {
            'registry' => [],
            'export' => [
                ...ProviderBookingRequest::dateRules(true),
                'report' => ['required', Rule::in(['bookings', 'booking_value'])],
                'format' => ['sometimes', Rule::in(['csv'])],
                ...($this->input('report') === 'bookings' ? [
                    'status' => ['sometimes', Rule::in(ProviderDashboardRegistry::STATUSES)],
                    'search' => ['sometimes', 'required', 'string', 'max:32'],
                    'sort' => ['sometimes', Rule::in(['created_at', '-created_at', 'starts_at', '-starts_at'])],
                ] : []),
            ],
            default => [
                ...ProviderBookingRequest::dateRules(false),
                'compare' => ['sometimes', Rule::in(['previous'])],
                'kpi_ids' => ['sometimes', 'nullable', 'array', 'list', 'max:8'],
                'kpi_ids.*' => ['required', 'string', 'distinct', Rule::in(array_keys($registry->kpis()))],
                'chart_ids' => ['sometimes', 'nullable', 'array', 'list', 'max:4'],
                'chart_ids.*' => ['required', 'string', 'distinct', Rule::in(array_keys($registry->charts()))],
            ],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            ProviderBookingRequest::validateRange($validator);
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }
}
