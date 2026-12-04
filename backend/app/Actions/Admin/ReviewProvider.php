<?php

namespace App\Actions\Admin;

use App\Models\ProviderProfile;
use App\Services\Admin\RecordMarketplaceActivity;
use App\Services\Provider\ProviderEvidence;
use Illuminate\Validation\ValidationException;

class ReviewProvider
{
    public function __construct(private RecordMarketplaceActivity $activity, private ProviderEvidence $evidence) {}

    public function execute(string $providerId, int $adminId, string $status, string $reason, ?int $revision = null): ProviderProfile
    {
        return (new ProviderProfile)->getConnection()->transaction(function () use ($providerId, $adminId, $status, $reason, $revision): ProviderProfile {
            $profile = ProviderProfile::query()->lockForUpdate()->findOrFail($providerId);

            abort_if($profile->approval_status !== 'pending', 409, 'Only pending providers can be reviewed.');

            $managed = $profile->provider_type !== null || $profile->application_revision > 0;
            if ($managed && $revision === null) {
                throw ValidationException::withMessages(['application_revision' => 'The application revision is required.']);
            }
            abort_if($managed && ($revision < 1 || $revision !== $profile->application_revision), 409, 'The application revision has changed.');

            $account = $profile->user()->sharedLock()->first(['id', 'role', 'status', 'email_verified_at']);
            abort_unless(
                $account?->role === 'provider'
                    && ($account->status === 'active' || ($status === 'rejected' && $account->status === 'suspended'))
                    && (! $managed || $status !== 'approved' || $account->hasVerifiedEmail()),
                409,
                'This provider account is not eligible for the requested decision.',
            );

            if ($managed && $status === 'approved') {
                abort_if($profile->missingApplicationFields() !== [] || $this->evidence->integrityErrors($profile) !== [],
                    409, 'The submitted evidence is unavailable or incomplete.');
            }

            $profile->forceFill(['approval_status' => $status, 'reviewed_at' => now('UTC')]);
            abort_unless($profile->save(), 500, 'The provider review could not be saved.');
            $this->activity->recordProviderDecision($profile, $adminId, $status, $reason);

            return $profile;
        });
    }
}
