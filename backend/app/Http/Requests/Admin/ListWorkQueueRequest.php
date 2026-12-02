<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\WorkQueueQuery;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpFoundation\InputBag;

class ListWorkQueueRequest extends FormRequest
{
    private const MAX_PAGE = 10000;

    private ?CarbonImmutable $resolvedAsOf = null;

    protected function getInputSource(): InputBag
    {
        return $this->query;
    }

    public function rules(): array
    {
        $smart = $this->query('view') === 'smart';
        $types = $smart ? WorkQueueQuery::TYPES : WorkQueueQuery::LEGACY_TYPES;

        return [
            'view' => ['sometimes', 'required', 'string', 'in:smart'],
            'type' => ['sometimes', 'required', 'string', Rule::in($types)],
            ...($smart ? [
                'search' => ['nullable', 'string', 'max:100'],
                'sort' => ['sometimes', 'required', 'string', 'in:default,oldest,newest'],
                'page' => ['sometimes', 'required', 'integer', 'between:1,'.self::MAX_PAGE],
                'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
                'as_of' => ['sometimes', 'required', 'date_format:'.BookingCreationWindow::FILTER_FORMAT],
            ] : []),
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty() || $this->query('view') !== 'smart') {
                return;
            }

            $data = $validator->getData();
            if (array_diff(array_keys($data), array_keys($validator->getRules())) !== []) {
                $validator->errors()->add('query', 'The query contains unsupported parameters.');
            }

            $now = CarbonImmutable::now('UTC')->startOfSecond();
            $this->resolvedAsOf = isset($data['as_of']) ? CarbonImmutable::parse($data['as_of'])->utc() : $now;
            if ($this->resolvedAsOf->greaterThan($now)) {
                $validator->errors()->add('as_of', 'The reference time may not be in the future.');
            }
        }];
    }

    public function asOf(): CarbonImmutable
    {
        return $this->resolvedAsOf;
    }
}
