<?php

namespace App\Http\Resources\Customer;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProjectResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (string) $this->id,
            ...$this->only(['title', 'status', 'budget']),
            'currency' => 'JOD',
            'target_delivery_date' => $this->target_delivery_date?->toDateString(),
            'updated_at' => $this->updated_at?->toISOString(),
            $this->mergeWhen(! $request->routeIs('customer.projects.index'), fn () => $this->only([
                'brief', 'brand_name', 'objective', 'target_audience', 'target_channels', 'planned_deliverables', 'planning', 'planning_revision',
            ])),
        ];
    }
}
