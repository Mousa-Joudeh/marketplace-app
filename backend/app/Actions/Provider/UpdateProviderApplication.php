<?php

namespace App\Actions\Provider;

use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Provider\ProviderEvidence;
use Illuminate\Database\QueryException;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

final class UpdateProviderApplication
{
    private const BUSINESS_FIELDS = ['business_legal_name', 'business_registration_number', 'business_authority_basis'];

    public function __construct(private ProviderEvidence $evidence) {}

    public function execute(User $owner, array $input): ProviderProfile
    {
        try {
            return $owner->getConnection()->transaction(fn () => $this->update($owner, $input));
        } catch (QueryException) {
            Log::warning('Provider application could not be saved.', ['exception_type' => QueryException::class]);
            abort(503, 'The application could not be saved.');
        }
    }

    private function update(User $owner, array $input): ProviderProfile
    {
        $profile = ProviderProfile::lockEditableApplication($owner);
        $type = $input['provider_type'] ?? $profile->provider_type;
        if ($type !== 'business') {
            foreach (Arr::only($input, self::BUSINESS_FIELDS) as $field => $value) {
                if ($value !== null) {
                    throw ValidationException::withMessages([$field => 'This field is only available for business applications.']);
                }
            }
        }

        $files = $profile->evidenceFiles();
        $basis = $profile->businessAuthorityBasis();
        if ($type !== $profile->provider_type || $type !== 'business') {
            $profile->forceFill(['business_legal_name' => null, 'business_registration_number' => null]);
            $basis = null;
        }

        $profile->forceFill(Arr::except($input, ['business_authority_basis']));
        if (array_key_exists('business_authority_basis', $input)) {
            $basis = $input['business_authority_basis'];
        }
        $profile->setApplicationEvidence($basis, $files);

        $retained = array_intersect_key($files, array_flip($profile->requiredDocuments()));
        $profile->setApplicationEvidence($basis, $retained);
        abort_unless($profile->save(), 500, 'The application could not be saved.');
        $this->evidence->retireAfterCommit($profile, array_column(array_diff_key($files, $retained), 'key'));

        return $profile;
    }
}
