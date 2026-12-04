<?php

namespace App\Actions\Fortify;

use App\Models\User;
use App\Services\Auth\AccountSessions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\ResetsUserPasswords;

class ResetUserPassword implements ResetsUserPasswords
{
    use PasswordValidationRules;

    public function __construct(private AccountSessions $sessions) {}

    /**
     * Validate and reset the user's forgotten password.
     *
     * @param  array<string, string>  $input
     *
     * @throws ValidationException
     */
    public function reset(User $user, array $input): void
    {
        Validator::make($input, [
            'password' => $this->passwordRules(),
        ])->validate();

        abort_unless($user->forceFill([
            'password' => Hash::make($input['password']),
        ])->save(), 500, 'The password could not be saved.');
        $this->sessions->revokeAll($user);
    }
}
