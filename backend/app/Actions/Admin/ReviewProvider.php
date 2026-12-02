<?php

namespace App\Actions\Admin;

use App\Models\ProviderProfile;
use App\Services\Admin\RecordMarketplaceActivity;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class ReviewProvider
{
    public function __construct(private RecordMarketplaceActivity $activity) {}

    public function execute(string $providerId, int $adminId, string $status, string $reason): ProviderProfile
    {
        $profile = DB::transaction(function () use ($providerId, $adminId, $status): ProviderProfile {
            $profile = ProviderProfile::query()->lockForUpdate()->findOrFail($providerId);

            abort_if($profile->approval_status !== 'pending', 409, 'Only pending providers can be reviewed.');

            $account = $profile->user()->sharedLock()->first(['id', 'role', 'status']);
            abort_unless(
                $account?->role === 'provider'
                    && ($account->status === 'active' || ($status === 'rejected' && $account->status === 'suspended')),
                409,
                'This provider account is not eligible for the requested decision.',
            );

            $profile->approval_status = $status;
            abort_unless($profile->save(), 500, 'The provider review could not be saved.');
            $this->activity->record('provider.'.$status, 'providers', $profile, $adminId, 'pending', $status);

            return $profile;
        });

        try {
            Log::channel('single')->info('Provider approval decision', [
                'admin_id' => $adminId,
                'provider_id' => $profile->getKey(),
                'previous_status' => 'pending',
                'new_status' => $status,
                'reason' => $reason,
            ]);
        } catch (Throwable) {
            error_log("Could not log provider approval decision for provider {$profile->getKey()} by admin {$adminId}.");
        }

        return $profile;
    }
}
