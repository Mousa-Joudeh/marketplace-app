<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpFoundation\InputBag;

class ShowAdminRecordRequest extends FormRequest
{
    protected function getInputSource(): InputBag
    {
        return $this->query;
    }

    public function rules(): array
    {
        return ['view' => ['sometimes', 'required', 'string', 'in:preview']];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($this->query('view') === 'preview' && array_diff(array_keys($validator->getData()), ['view']) !== []) {
                $validator->errors()->add('query', 'The preview query contains unsupported parameters.');
            }
        }];
    }

    public function isPreview(): bool
    {
        return $this->validated('view') === 'preview';
    }
}
