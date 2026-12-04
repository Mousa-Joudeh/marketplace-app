<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\MarketplacePerformanceQuery;
use Illuminate\Foundation\Http\FormRequest;

class ListProvidersRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['sometimes', 'required', 'string', 'in:draft,pending,approved,rejected,all'],
            'account_status' => ['sometimes', 'required', 'string', 'in:active,suspended'],
            ...MarketplacePopulationFilters::rules(
                $this,
                MarketplacePerformanceQuery::PROVIDER_PERIOD_METRICS,
                MarketplacePerformanceQuery::PROVIDER_SNAPSHOT_METRICS,
            ),
        ];
    }

    public function after(): array
    {
        return [MarketplacePopulationFilters::validateWindow(...)];
    }
}
