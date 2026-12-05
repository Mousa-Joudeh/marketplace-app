<?php

namespace App\Http\Resources\Provider;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderReviewResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (string) $this->id,
            'booking_id' => (string) $this->booking_id,
            'rating' => $this->rating,
            'title' => $this->title,
            'comment' => $this->comment,
            'is_anonymous' => $this->is_anonymous,
            'provider_reply' => $this->provider_reply,
            'provider_replied_at' => $this->provider_replied_at?->toISOString(),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
