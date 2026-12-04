<?php

namespace App\Actions\Fortify;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\UpdatesUserPasswords;

class UpdateUserPassword implements UpdatesUserPasswords
{
    use PasswordValidationRules;

    /**
     * Validate and update the user's password.
     *
     * @param  array<string, string>  $input
     *
     * @throws ValidationException
     */
    public function update(User $user, array $input): void
    {
        Validator::make($input, [
            'current_password' => ['required', 'string', 'current_password:web'],
            'password' => $this->passwordRules(),
        ], [
            'current_password.current_password' => __('The provided password does not match your current password.'),
        ])->validateWithBag('updatePassword');

        $password = Hash::make($input['password']);
        $user->getConnection()->transaction(function () use ($user, $input, $password): void {
            $account = User::query()->lockForUpdate()->findOrFail($user->getKey());

            if (! Hash::check($input['current_password'], $account->getAuthPassword())) {
                throw ValidationException::withMessages([
                    'current_password' => __('The provided password does not match your current password.'),
                ])->errorBag('updatePassword');
            }

            $account->password = $password;
            abort_unless($account->save(), 500, 'The password could not be saved.');
            Password::broker(config('fortify.passwords'))->deleteToken($account);
            $user->password = $account->password;
        });
    }
}
