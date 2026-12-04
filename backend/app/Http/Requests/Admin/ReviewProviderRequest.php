<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class ReviewProviderRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', 'in:approved,rejected'],
            'reason' => ['required', 'string', 'max:1000'],
            'application_revision' => ['sometimes', 'required', 'integer', 'between:1,4294967295'],
        ];
    }
}
