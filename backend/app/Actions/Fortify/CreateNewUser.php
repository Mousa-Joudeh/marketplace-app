<?php

namespace App\Actions\Fortify;

use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\CreatesNewUsers;

class CreateNewUser implements CreatesNewUsers
{
    use PasswordValidationRules;

    public function __construct(private RecordMarketplaceActivity $activity) {}

    /**
     * Validate and create a newly registered user.
     *
     * @param  array<string, string>  $input
     *
     * @throws ValidationException
     */
    public function create(array $input): User
    {
        Validator::make($input, [
            'name' => ['required', 'string', 'max:255'],
            'email' => [
                'required',
                'string',
                'email',
                'max:255',
                Rule::unique(User::class),
            ],
            'password' => $this->passwordRules(),
        ])->validate();

        $password = Hash::make($input['password']);

        return DB::transaction(function () use ($input, $password): User {
            $user = new User([
                'name' => $input['name'],
                'email' => $input['email'],
                'password' => $password,
            ]);
            $user->forceFill(['role' => 'customer', 'status' => 'active']);
            abort_unless($user->save(), 500, 'The account could not be registered.');
            $this->activity->record('user.registered', 'users', $user, $user->getKey());

            return $user;
        });
    }
}
