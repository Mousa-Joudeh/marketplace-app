<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Arr;

final class CurrentUserResource extends JsonResource
{
    public static $wrap = null;

    public function toArray(Request $request): array
    {
        return Arr::only($this->resource->attributesToArray(), [
            'id', 'name', 'phone', 'avatar_path', 'city', 'role', 'status', 'email',
            'email_verified_at', 'created_at', 'updated_at', 'deleted_at',
            'two_factor_confirmed_at', 'first_name', 'last_name', 'locale',
        ]);
    }
}
