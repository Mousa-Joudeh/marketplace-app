<?php

namespace App\Actions\Provider;

use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Provider\ProviderEvidence;
use Illuminate\Validation\ValidationException;

final class SubmitProviderApplication
{
    public function __construct(private ProviderEvidence $evidence) {}

    public function execute(User $owner): ProviderProfile
    {
        return $owner->getConnection()->transaction(function () use ($owner): ProviderProfile {
            $profile = ProviderProfile::lockEditableApplication($owner);
            $errors = $this->evidence->integrityErrors($profile);
            foreach ($profile->missingApplicationFields() as $field) {
                $errors[$field] = 'This field is required before submission.';
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            abort_if($profile->application_revision === 4294967295, 409, 'The application revision limit was reached.');
            $profile->forceFill([
                'approval_status' => 'pending',
                'application_revision' => $profile->application_revision + 1,
                'submitted_at' => now('UTC'),
                'reviewed_at' => null,
            ]);
            abort_unless($profile->save(), 500, 'The application could not be submitted.');

            return $profile;
        });
    }
}
