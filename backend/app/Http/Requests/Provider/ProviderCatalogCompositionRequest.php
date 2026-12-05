<?php

namespace App\Http\Requests\Provider;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class ProviderCatalogCompositionRequest extends FormRequest
{
    public function rules(): array
    {
        return self::itemRules($this->route('type'));
    }

    public static function itemRules(string $type): array
    {
        $package = $type === 'packages';
        $fields = 'id,quantity,is_optional,addon_price,addon_pricing_unit,notes,sort_order';
        return [
            'items' => [$package ? 'required' : 'present', 'array', 'list', 'max:50'],
            'items.*' => ['required', 'array:'.$fields.($package ? ',type,duration_minutes' : '')],
            'items.*.id' => ['required', 'integer', 'min:1'],
            'items.*.quantity' => ['required', 'integer', 'between:1,100000'],
            'items.*.is_optional' => ['required', 'boolean'],
            'items.*.addon_price' => ['nullable', 'numeric', 'decimal:0,3', 'gt:0', 'max:999999999.999'],
            'items.*.addon_pricing_unit' => ['nullable', Rule::in(['per_booking', 'per_hour'])],
            'items.*.notes' => ['nullable', 'string', 'max:1000'],
            'items.*.sort_order' => ['sometimes', 'required', 'integer', 'between:0,10000'],
            ...($package ? [
                'items.*.type' => ['required', Rule::in(['spaces', 'services', 'equipment'])],
                'items.*.duration_minutes' => ['nullable', 'integer', 'between:1,1440'],
            ] : []),
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->all()), ['items'])) {
                $validator->errors()->add('request', 'The request includes unsupported fields.');
            }
        }];
    }
}
