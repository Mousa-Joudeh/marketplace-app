<?php

namespace App\Actions\Provider;

use App\Jobs\DeliverProviderVerification;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class RegisterProvider
{
    public function __construct(private RecordMarketplaceActivity $activity) {}

    public function execute(array $input): void
    {
        $password = Hash::make($input['password']);
        $user = new User;

        try {
            $user->getConnection()->transaction(function () use ($user, $input, $password): void {
                $user->forceFill([
                    'name' => $input['name'],
                    'email' => $input['email'],
                    'password' => $password,
                    'role' => 'provider',
                    'status' => 'active',
                ]);
                abort_unless($user->save(), 500, 'The Provider account could not be created.');

                $profile = new ProviderProfile([
                    'display_name' => $input['display_name'],
                    'city' => $input['city'],
                    'slug' => 'provider-'.Str::lower((string) Str::ulid()),
                ]);
                $profile->forceFill([
                    'provider_type' => $input['provider_type'],
                    'approval_status' => 'draft',
                ]);
                abort_unless($user->providerProfile()->save($profile) !== false, 500, 'The Provider profile could not be created.');

                $this->activity->record('user.registered', 'users', $user, $user->getKey());
                DeliverProviderVerification::enqueue($user);
            });
        } catch (UniqueConstraintViolationException $exception) {
            if (! User::withTrashed()->where('email', $input['email'])->exists()) {
                throw $exception;
            }

            throw ValidationException::withMessages(['email' => __('validation.unique', ['attribute' => 'email'])]);
        }
    }
}
