<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\AdminSearchQuery;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpFoundation\InputBag;

class SearchAdminRequest extends FormRequest
{
    private const MAX_QUERY_BYTES = 2048;

    protected function getInputSource(): InputBag
    {
        return $this->query;
    }

    public function rules(): array
    {
        if ($this->oversized()) {
            return [];
        }

        return [
            'q' => ['required', 'string', 'max:100', 'regex:/^(?:[1-9]|.{2,100})$/usD'],
            'types' => ['sometimes', 'required', 'array', 'list', 'max:'.count(AdminSearchQuery::TYPES)],
            'types.*' => ['bail', 'required', 'string', 'distinct:strict', Rule::in(AdminSearchQuery::TYPES)],
            'limit' => ['sometimes', 'required', 'integer', 'between:1,5'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($this->oversized()) {
                $validator->errors()->add('query', 'The query may not exceed 2048 bytes.');
            } elseif (array_diff(array_keys($validator->getData()), ['q', 'types', 'limit']) !== []) {
                $validator->errors()->add('query', 'The query contains unsupported parameters.');
            }
        }];
    }

    private function oversized(): bool
    {
        return strlen((string) $this->server('QUERY_STRING')) > self::MAX_QUERY_BYTES;
    }
}
