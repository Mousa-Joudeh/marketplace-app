<?php

namespace App\Http\Controllers\Provider;

use App\Http\Requests\Provider\UpdateProviderProfileRequest;
use App\Http\Resources\Provider\ProviderProfileResource;
use App\Models\ProviderProfile;
use App\Services\Catalog\PublicCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ProviderProfileController
{
    public function show(Request $request): JsonResponse
    {
        return $this->respond($request->user()->providerProfile()->operational()->firstOrFail());
    }

    public function update(UpdateProviderProfileRequest $request): JsonResponse
    {
        $owner = $request->user();
        $profile = $owner->getConnection()->transaction(function () use ($owner, $request): ProviderProfile {
            $profile = ProviderProfile::lockOperationalFor($owner);
            abort_unless($profile->fill($request->validated())->save(), 500, 'The Provider profile could not be saved.');

            return $profile;
        });

        return $this->respond($profile);
    }

    public function publicShow(string $slug, PublicCatalog $catalog): JsonResponse
    {
        return (new ProviderProfileResource($catalog->providerProfile($slug), publicProfile: true))
            ->response()->header('Cache-Control', 'no-store');
    }

    private function respond(ProviderProfile $profile): JsonResponse
    {
        return (new ProviderProfileResource($profile))->response()->header('Cache-Control', 'no-store');
    }
}
