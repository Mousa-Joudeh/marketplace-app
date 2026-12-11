<?php

namespace App\Http\Resources\Customer;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class AccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (string) $this->id,
            'role' => 'customer',
            'name' => $this->name,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'locale' => $this->locale,
            'privacy_preferences' => $this->privacy_preferences ?? (object) [],
            'notification_preferences' => $this->notification_preferences ?? (object) [],
            'email' => $this->email,
            'email_verified_at' => $this->email_verified_at?->toISOString(),
            'phone' => $this->phone,
            'city' => $this->city,
            'two_factor_enabled' => $this->two_factor_confirmed_at !== null,
        ];
    }
}
