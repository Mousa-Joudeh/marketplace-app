<?php

namespace App\Actions\Auth;

use App\Models\User;
use Illuminate\Auth\Events\Verified;

final class CompleteEmailVerification
{
    public function execute(User $user, string $role, string $hash): void
    {
        $connection = $user->getConnection();
        $connection->transaction(function () use ($user, $role, $hash, $connection): void {
            $account = $user->newQuery()->lockForUpdate()->find($user->getKey());
            abort_unless($account?->role === $role && $account->status === 'active', 403);
            abort_unless(hash_equals(sha1($account->getEmailForVerification()), $hash), 403);

            if (! $account->hasVerifiedEmail()) {
                abort_unless($account->markEmailAsVerified(), 500, 'Email verification could not be saved.');
                $connection->afterCommit(fn () => event(new Verified($account)));
            }
        });
    }
}
