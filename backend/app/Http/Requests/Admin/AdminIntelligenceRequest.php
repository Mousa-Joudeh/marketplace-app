<?php

namespace App\Http\Requests\Admin;

use App\Services\Admin\BookingCreationWindow;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpFoundation\InputBag;

class AdminIntelligenceRequest extends ShowAnalyticsRequest
{
    protected function getInputSource(): InputBag
    {
        return $this->isMethod('POST') ? parent::getInputSource() : $this->query;
    }

    public function rules(): array
    {
        return [
            ...parent::rules(),
            ...($this->isMethod('POST') ? ['mode' => ['sometimes', 'required', 'string', 'in:hybrid']] : []),
        ];
    }

    public function after(): array
    {
        return [...parent::after(), function (Validator $validator): void {
            $data = $validator->getData();
            if ($this->isMethod('POST') && ($data['mode'] ?? null) !== 'hybrid') {
                return;
            }
            $allowed = $this->isMethod('POST') ? ['mode', 'date_from', 'date_to'] : ['date_from', 'date_to'];
            if (strlen((string) $this->server('QUERY_STRING')) > 2048
                || ($this->isMethod('POST') && strlen($this->getContent()) > 2048)
                || array_diff(array_keys($data), $allowed) !== []) {
                $validator->errors()->add('input', 'The request is too large or contains unsupported parameters.');
            }
            if ($validator->errors()->isEmpty() && isset($data['date_to'])
                && $data['date_to'] > now(BookingCreationWindow::TIMEZONE)->toDateString()) {
                $validator->errors()->add('date_to', 'The reporting period may not end in the future.');
            }
        }];
    }
}
