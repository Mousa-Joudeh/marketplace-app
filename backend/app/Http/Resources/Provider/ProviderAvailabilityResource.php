<?php

namespace App\Http\Resources\Provider;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderAvailabilityResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $rule = $this->resource;
        return [
            ...$rule->only(['id', 'kind', 'reason', 'day_of_week']),
            'resource_type' => match (true) {
                $rule->space_id !== null => 'spaces',
                $rule->service_id !== null => 'services',
                $rule->package_id !== null => 'packages',
                default => null,
            },
            'resource_id' => $rule->space_id ?? $rule->service_id ?? $rule->package_id,
            'start_time' => $rule->start_time === null ? null : substr($rule->start_time, 0, 5),
            'end_time' => $rule->end_time === null ? null : substr($rule->end_time, 0, 5),
            'starts_at' => $rule->starts_at?->toISOString(),
            'ends_at' => $rule->ends_at?->toISOString(),
            'effective_from' => $rule->effective_from?->toDateString(),
            'effective_until' => $rule->effective_until?->toDateString(),
        ];
    }
}
