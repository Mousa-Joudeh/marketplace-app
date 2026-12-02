<?php

namespace App\Actions\Admin;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class UpdateDashboardPreferences
{
    public function execute(User $admin, int $revision, array $layout): array
    {
        return DB::transaction(function () use ($admin, $revision, $layout): array {
            // Lock the owner even when there is no preference row yet.
            $owner = User::query()->whereKey($admin->getKey())->lockForUpdate()->first();
            abort_unless($owner, 403);
            Gate::forUser($owner)->authorize('access-admin');

            $relationship = $owner->adminDashboardPreference();
            $preference = $relationship->lockForUpdate()->first();
            $currentRevision = $preference?->revision ?? 0;

            if ($revision !== $currentRevision) {
                return ['preference' => $preference, 'conflict' => true];
            }

            $preference ??= $relationship->make();
            $preference->fill($layout);
            $preference->revision = $currentRevision + 1;
            $preference->save();

            return ['preference' => $preference->refresh(), 'conflict' => false];
        }, 3);
    }
}
