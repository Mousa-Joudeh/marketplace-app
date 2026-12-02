<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Admin\UpdateDashboardPreferences;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateDashboardPreferencesRequest;
use App\Models\AdminDashboardPreference;
use App\Services\Admin\DashboardPreferenceOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardPreferencesController extends Controller
{
    public function show(Request $request, DashboardPreferenceOptions $options): JsonResponse
    {
        return $this->respond($request->user()->adminDashboardPreference()->first(), $options);
    }

    public function update(
        UpdateDashboardPreferencesRequest $request,
        DashboardPreferenceOptions $options,
        UpdateDashboardPreferences $update,
    ): JsonResponse {
        $layout = $request->boolean('reset_to_default')
            ? $options->defaults()
            : $request->safe()->only(array_keys(DashboardPreferenceOptions::LIMITS));

        $result = $update->execute($request->user(), $request->validated('revision'), $layout);

        return $this->respond($result['preference'], $options, $result['conflict']);
    }

    private function respond(
        ?AdminDashboardPreference $preference,
        DashboardPreferenceOptions $options,
        bool $conflict = false,
    ): JsonResponse {
        return response()->json([
            'preferences' => $preference?->only(array_keys(DashboardPreferenceOptions::LIMITS)) ?? $options->defaults(),
            'revision' => $preference?->revision ?? 0,
            'schema_version' => $preference?->schema_version ?? 1,
            'defaults' => $options->defaults(),
            'limits' => DashboardPreferenceOptions::LIMITS,
            'options' => $options->options(),
            ...($conflict ? ['message' => 'The dashboard preferences have changed.'] : []),
        ], $conflict ? 409 : 200)->header('Cache-Control', 'private, no-store');
    }
}
