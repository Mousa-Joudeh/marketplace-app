<?php

namespace App\Http\Requests\Provider;

use App\Services\Provider\ProviderAiRegistry;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class ProviderAiRequest extends FormRequest
{
    public function rules(): array
    {
        return $this->route()->getActionMethod() === 'tools'
            ? [] : app(ProviderAiRegistry::class)->rules($this->route('tool'));
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            ProviderBookingRequest::validateRange($validator);
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
            if ($this->route('tool') === 'scheduling' && ! $validator->errors()->hasAny(['from', 'until'])) {
                $from = CarbonImmutable::parse($this->input('from'), 'Asia/Amman');
                $until = CarbonImmutable::parse($this->input('until'), 'Asia/Amman');
                if ($from->lt(CarbonImmutable::today('Asia/Amman')) || $until->gte($from->addDays(7))) {
                    $validator->errors()->add('until', 'Choose up to seven calendar days starting today or later.');
                }
            }
        }];
    }
}
