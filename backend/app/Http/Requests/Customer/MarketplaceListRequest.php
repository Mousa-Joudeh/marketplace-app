<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class MarketplaceListRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'between:1,1000'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
            'lang' => ['sometimes', Rule::in(['en', 'ar'])],
        ] + match ($this->route()->getActionMethod()) {
            'listings' => $this->listingRules(),
            'providers' => [
                'search' => ['sometimes', 'string', 'min:1', 'max:100'],
                'city' => ['sometimes', 'string', 'min:1', 'max:100'],
                'type' => ['sometimes', Rule::in(['creative', 'company'])],
                'category' => ['sometimes', 'string', 'min:1', 'max:255'],
                'min_rating' => ['sometimes', 'numeric', 'decimal:0,2', 'between:1,5'],
                'listing_type' => ['sometimes', Rule::in(['spaces', 'services', 'packages'])],
                'sort' => ['sometimes', Rule::in(['name', '-name', 'rating', '-rating', 'review_count', '-review_count'])],
            ],
            'categories' => ['search' => ['sometimes', 'string', 'min:1', 'max:100']],
            'reviews', 'listingReviews' => ['rating' => ['sometimes', 'integer', 'between:1,5']],
            default => [],
        };
    }

    private function listingRules(): array
    {
        $type = $this->route('type');
        $sorts = ['newest', 'title', '-title'];
        if ($type !== null) {
            array_push($sorts, 'price', '-price', 'rating', '-rating');
        }

        return [
            'search' => ['sometimes', 'string', 'min:1', 'max:100'],
            'category' => ['sometimes', 'string', 'min:1', 'max:255'],
            'city' => ['sometimes', 'string', 'min:1', 'max:100'],
            'provider' => ['sometimes', 'string', 'min:1', 'max:255'],
            'sort' => ['sometimes', Rule::in($sorts)],
            'image_limit' => ['sometimes', 'integer', 'between:1,10'],
        ] + ($type === null ? [] : [
            'min_price' => ['sometimes', 'numeric', 'decimal:0,3', 'between:0,999999999.999'],
            'max_price' => ['sometimes', 'numeric', 'decimal:0,3', 'between:0,999999999.999'],
            'min_rating' => ['sometimes', 'numeric', 'decimal:0,2', 'between:1,5'],
            'equipment_category' => ['sometimes', 'string', 'min:1', 'max:255'],
        ]) + match ($type) {
            'spaces' => [
                'price_unit' => ['sometimes', Rule::in(['hourly', 'daily'])],
                'min_capacity' => ['sometimes', 'integer', 'between:1,100000'],
                'amenities' => ['sometimes', 'array', 'list', 'min:1', 'max:10'],
                'amenities.*' => ['required', 'string', 'distinct', 'max:120'],
                'bounds' => ['sometimes', 'array:south,west,north,east'],
                'bounds.south' => ['required_with:bounds', 'numeric', 'decimal:0,6', 'between:-90,90'],
                'bounds.north' => ['required_with:bounds', 'numeric', 'decimal:0,6', 'between:-90,90', 'gt:bounds.south'],
                'bounds.west' => ['required_with:bounds', 'numeric', 'decimal:0,6', 'between:-180,180'],
                'bounds.east' => ['required_with:bounds', 'numeric', 'decimal:0,6', 'between:-180,180'],
            ],
            'services' => [
                'location_mode' => ['sometimes', Rule::in(['remote', 'onsite', 'customer_location'])],
                'pricing_unit' => ['sometimes', Rule::in(['fixed', 'hourly'])],
                'provider_type' => ['sometimes', Rule::in(['creative', 'company'])],
            ],
            'packages' => [
                'included_space' => ['sometimes', 'string', 'min:1', 'max:255'],
                'included_service' => ['sometimes', 'string', 'min:1', 'max:255'],
            ],
            default => [],
        };
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if (array_diff(array_keys($this->query()), array_keys($this->rules())) !== []) {
                $validator->errors()->add('query', 'The query contains unsupported fields.');
            }
            if ($validator->errors()->isNotEmpty() || $this->route()->getActionMethod() !== 'listings') {
                return;
            }

            $filters = $validator->validated();
            $usesPrice = isset($filters['min_price']) || isset($filters['max_price'])
                || in_array($filters['sort'] ?? null, ['price', '-price'], true);
            $type = $this->route('type');
            $unit = match ($type) {
                'spaces' => 'price_unit',
                'services' => 'pricing_unit',
                default => null,
            };
            if ($usesPrice && $unit !== null && ! isset($filters[$unit])) {
                $validator->errors()->add($unit, 'Select a price unit to compare prices.');
            }
            if ($type === 'spaces' && isset($filters['price_unit']) && ! $usesPrice) {
                $validator->errors()->add('price_unit', 'A space price unit requires a price filter or sort.');
            }
            if (isset($filters['min_price'], $filters['max_price']) && $filters['max_price'] < $filters['min_price']) {
                $validator->errors()->add('max_price', 'The maximum price must be at least the minimum price.');
            }
            if (isset($filters['bounds'])) {
                $bounds = $filters['bounds'];
                // 180° to -180° is a zero-width crossing. -180° to 180° spans the full world.
                if (! isset($bounds['south'], $bounds['west'], $bounds['north'], $bounds['east'])
                    || (float) $bounds['west'] === (float) $bounds['east']
                    || ((float) $bounds['west'] === 180.0 && (float) $bounds['east'] === -180.0)) {
                    $validator->errors()->add('bounds', 'Supply four viewport edges spanning a nonzero area.');
                }
            }
        }];
    }
}
