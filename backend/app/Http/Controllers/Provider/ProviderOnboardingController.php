<?php

namespace App\Http\Controllers\Provider;

use App\Actions\Provider\SubmitProviderApplication;
use App\Actions\Provider\UpdateProviderApplication;
use App\Http\Requests\Provider\UpdateProviderApplicationRequest;
use App\Http\Resources\Provider\ProviderApplicationResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class ProviderOnboardingController
{
    public function show(Request $request): JsonResponse
    {
        $owner = $request->user();
        $profile = $owner->providerProfile()->firstOrFail()->setRelation('user', $owner);
        Gate::authorize('viewApplication', $profile);

        return (new ProviderApplicationResource($profile))->response()->header('Cache-Control', 'private, no-store');
    }

    public function update(UpdateProviderApplicationRequest $request, UpdateProviderApplication $action): JsonResponse
    {
        $profile = $action->execute($request->user(), $request->validated());

        return (new ProviderApplicationResource($profile))->response()->header('Cache-Control', 'private, no-store');
    }

    public function submit(Request $request, SubmitProviderApplication $action): JsonResponse
    {
        if ($request->all() !== []) {
            throw ValidationException::withMessages(['request' => 'The submission request must be empty.']);
        }
        $profile = $action->execute($request->user());

        return (new ProviderApplicationResource($profile))->response()->header('Cache-Control', 'private, no-store');
    }
}
