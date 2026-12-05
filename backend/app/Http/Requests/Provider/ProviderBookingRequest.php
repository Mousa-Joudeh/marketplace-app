<?php

namespace App\Http\Requests\Provider;

use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderBookingRequest extends FormRequest
{
    public function rules(): array
    {
        $action = $this->route()->getActionMethod();

        return match ($action) {
            'index', 'export' => [
                ...self::dateRules($action === 'export'),
                'search' => ['sometimes', 'required', 'string', 'max:32'],
                'status' => ['sometimes', Rule::in(['pending', 'confirmed', 'completed', 'cancelled', 'rejected'])],
                'sort' => ['sometimes', Rule::in(['created_at', '-created_at', 'starts_at', '-starts_at'])],
                ...($action === 'export' ? ['format' => ['sometimes', Rule::in(['csv'])]] : self::paginationRules()),
            ],
            'reject' => ['reason' => ['nullable', 'string', 'max:1000']],
            default => [],
        };
    }

    public static function paginationRules(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'between:1,10000'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ];
    }

    public static function dateRules(bool $required): array
    {
        return [
            'from' => [$required ? 'required' : 'required_with:until', 'date_format:Y-m-d'],
            'until' => [$required ? 'required' : 'required_with:from', 'date_format:Y-m-d', 'after_or_equal:from'],
        ];
    }

    public static function validateRange(Validator $validator): void
    {
        $data = $validator->getData();
        if (! $validator->errors()->hasAny(['from', 'until']) && isset($data['from'], $data['until'])) {
            $from = CarbonImmutable::parse($data['from'], 'Asia/Amman');
            $until = CarbonImmutable::parse($data['until'], 'Asia/Amman');
            if ($until->gte($from->addDays(366))) {
                $validator->errors()->add('until', 'Request at most 366 calendar days.');
            }
        }
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            self::validateRange($validator);
            if (array_diff(array_keys($this->all()), array_keys($this->rules()))) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }
}
