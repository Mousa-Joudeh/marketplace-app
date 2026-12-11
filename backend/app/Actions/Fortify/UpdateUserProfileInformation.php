<?php

namespace App\Actions\Fortify;

use App\Models\User;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\UpdatesUserProfileInformation;

class UpdateUserProfileInformation implements UpdatesUserProfileInformation
{
    /**
     * Validate and update the given user's profile information.
     *
     * @param  array<string, string>  $input
     *
     * @throws ValidationException
     */
    public function update(User $user, array $input): void
    {
        Validator::make($input, [
            'name' => ['required', 'string', 'max:255'],

            'email' => [
                'required',
                'string',
                'email',
                'max:255',
                Rule::unique('users')->ignore($user->id),
            ],
        ])->validateWithBag('updateProfileInformation');

        $user->getConnection()->transaction(function () use ($user, $input): void {
            $account = User::query()->lockForUpdate()->findOrFail($user->getKey());
            $emailChanged = $input['email'] !== $account->email;
            if ($emailChanged && $account->role === 'provider') {
                throw ValidationException::withMessages([
                    'email' => 'Provider email addresses cannot be changed through this endpoint.',
                ])->errorBag('updateProfileInformation');
            }
            if ($emailChanged && $account->role === 'customer') {
                throw ValidationException::withMessages([
                    'email' => 'Customer email changes require verification of the new address.',
                ])->errorBag('updateProfileInformation');
            }

            if ($emailChanged) {
                Password::broker(config('fortify.passwords'))->deleteToken($account);
            }

            if ($emailChanged && $account instanceof MustVerifyEmail) {
                $this->updateVerifiedUser($account, $input);
            } else {
                abort_unless($account->forceFill([
                    'name' => $input['name'],
                    'email' => $input['email'],
                ])->save(), 500, 'The account profile could not be saved.');
            }
        });
    }

    /**
     * Update the given verified user's profile information.
     *
     * @param  array<string, string>  $input
     */
    protected function updateVerifiedUser(User $user, array $input): void
    {
        $user->forceFill([
            'name' => $input['name'],
            'email' => $input['email'],
            'email_verified_at' => null,
        ])->save();

        $user->sendEmailVerificationNotification();
    }
}
