<?php

namespace App\Http\Requests\Admin;

use App\Models\MarketplaceActivityEvent;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Pagination\Cursor;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpFoundation\InputBag;

class ListMarketplaceActivityRequest extends FormRequest
{
    public const UTC_FORMAT = 'Y-m-d\TH:i:s.u\Z';

    private array $window;

    protected function getInputSource(): InputBag
    {
        return $this->query;
    }

    public function rules(): array
    {
        $id = ['string', 'regex:/^[1-9][0-9]{0,19}$/D'];
        $date = 'date_format:Y-m-d\TH:i:s\Z,'.self::UTC_FORMAT;
        $types = $this->routeIs('admin.audit-log') ? MarketplaceActivityEvent::auditedTypes() : array_keys(MarketplaceActivityEvent::TYPES);
        $definitions = array_intersect_key(MarketplaceActivityEvent::TYPES + MarketplaceActivityEvent::CUSTOMER_AUDIT_TYPES, array_flip($types));

        return [
            'type' => ['sometimes', 'required', 'string', Rule::in($types)],
            'category' => ['sometimes', 'required', 'string', Rule::in(array_unique(array_column($definitions, 0)))],
            'subject_type' => ['required_with:subject_id', 'string', Rule::in(array_unique(array_merge(...array_column($definitions, 1))))],
            'subject_id' => ['required_with:subject_type', ...$id],
            ...($this->routeIs('admin.audit-log') ? ['actor_id' => ['sometimes', 'required', ...$id]] : []),
            'search' => ['sometimes', 'required', ...$id],
            'from' => ['sometimes', 'required', $date],
            'before' => ['sometimes', 'required', $date],
            'sort' => ['sometimes', 'required', 'string', 'in:newest,oldest'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
            'cursor' => ['sometimes', 'required', 'string', 'max:256', 'regex:/^[A-Za-z0-9_-]+$/D'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            $data = $validator->getData();
            if (strlen((string) $this->server('QUERY_STRING')) > 2048 || array_diff(array_keys($data), array_keys($validator->getRules())) !== []) {
                $validator->errors()->add('query', 'The query is too large or contains unsupported parameters.');
            }
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            foreach (['actor_id', 'subject_id', 'search'] as $key) {
                if (isset($data[$key]) && ! $this->validId($data[$key])) {
                    $validator->errors()->add($key, 'The identifier is out of range.');
                }
            }
            $now = CarbonImmutable::now('UTC');
            $before = isset($data['before']) ? CarbonImmutable::parse($data['before']) : $now;
            $from = isset($data['from']) ? CarbonImmutable::parse($data['from']) : $before->subDays(30);
            $this->window = ['from' => $from->format(self::UTC_FORMAT), 'before' => $before->format(self::UTC_FORMAT)];
            if ($before->greaterThan($now) || $before->lessThanOrEqualTo($from) || $before->greaterThan($from->addDays(90))) {
                $validator->errors()->add('before', 'Use a past UTC window greater than zero and no longer than 90 days.');
            }
            if (isset($data['cursor']) && $this->decodeCursor($data['cursor']) === null) {
                $validator->errors()->add('cursor', 'The cursor is invalid.');
            }
        }];
    }

    public function filters(): array
    {
        return array_replace($this->validated(), $this->window);
    }

    public function cursor(): ?Cursor
    {
        $value = $this->validated('cursor');

        return $value === null ? null : $this->decodeCursor($value);
    }

    private function decodeCursor(string $value): ?Cursor
    {
        $decoded = base64_decode(strtr($value, '-_', '+/'), true);
        $data = $decoded === false ? null : json_decode($decoded, true, 4, JSON_BIGINT_AS_STRING);
        if (! is_array($data) || count($data) !== 3 || ! is_bool($data['_pointsToNextItems'] ?? null)
            || ! is_string($data['occurred_at'] ?? null) || ! (is_int($data['id'] ?? null) || is_string($data['id'] ?? null))
            || ! $this->validId((string) $data['id'])) {
            return null;
        }
        $validTime = validator(['time' => $data['occurred_at']], ['time' => ['date_format:Y-m-d H:i:s.u']])->passes();

        return $validTime ? new Cursor(['occurred_at' => $data['occurred_at'], 'id' => (string) $data['id']], $data['_pointsToNextItems']) : null;
    }

    private function validId(string $value): bool
    {
        return preg_match('/^[1-9][0-9]{0,19}$/D', $value)
            && (strlen($value) < 20 || strcmp($value, '18446744073709551615') <= 0);
    }
}
