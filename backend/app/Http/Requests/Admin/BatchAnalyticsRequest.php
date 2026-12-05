<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\ChartRegistry;
use App\Services\Admin\DashboardPreferenceOptions;
use App\Services\Admin\KpiRegistry;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpFoundation\InputBag;

class BatchAnalyticsRequest extends ShowAnalyticsRequest
{
    private const MAX_QUERY_BYTES = 2048;

    protected function getInputSource(): InputBag
    {
        return $this->query;
    }

    public function rules(): array
    {
        if ($this->queryIsOversized()) {
            return [];
        }

        $kpis = app(KpiRegistry::class);
        $charts = array_column(app(ChartRegistry::class)->all(), 'id');

        return [
            ...parent::rules(),
            'kpi_ids' => ['sometimes', 'array', 'list', 'max:'.DashboardPreferenceOptions::LIMITS['kpi_ids']['max']],
            'kpi_ids.*' => ['bail', 'required', 'string', 'distinct:strict', Rule::in(array_column($kpis->all(), 'id'))],
            'chart_ids' => ['sometimes', 'array', 'list', 'max:'.DashboardPreferenceOptions::LIMITS['chart_widget_ids']['max']],
            'chart_ids.*' => ['bail', 'required', 'string', 'distinct:strict', Rule::in($charts)],
            'explorer_chart_id' => ['sometimes', 'required', 'string', Rule::in($charts)],
            'include_kpi_trends' => ['sometimes', 'required', 'string', 'in:0,1'],
            'compare' => ['sometimes', 'required', 'string', 'in:0,1'],
        ];
    }

    public function after(): array
    {
        if ($this->queryIsOversized()) {
            return [function (Validator $validator): void {
                $validator->errors()->add('selection', 'The query may not exceed 2048 bytes.');
            }];
        }

        return [
            ...parent::after(),
            function (Validator $validator): void {
                $data = $validator->getData();
                $allowed = ['kpi_ids', 'chart_ids', 'explorer_chart_id', 'include_kpi_trends', 'compare', 'date_from', 'date_to'];

                if (array_diff(array_keys($data), $allowed) !== []) {
                    $validator->errors()->add('selection', 'The query contains unsupported parameters.');
                }
                if (empty($data['kpi_ids']) && empty($data['chart_ids']) && empty($data['explorer_chart_id'])) {
                    $validator->errors()->add('selection', 'Select at least one KPI or chart.');
                }
                if ($validator->errors()->isEmpty()
                    && isset($data['date_to'])
                    && $data['date_to'] > now(BookingCreationWindow::TIMEZONE)->toDateString()) {
                    $validator->errors()->add('date_to', 'The reporting period may not end in the future.');
                }
            },
        ];
    }

    private function queryIsOversized(): bool
    {
        return strlen((string) $this->server('QUERY_STRING')) > self::MAX_QUERY_BYTES;
    }
}
