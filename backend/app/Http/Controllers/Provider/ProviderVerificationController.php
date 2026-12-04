<?php

namespace App\Http\Controllers\Provider;

use App\Jobs\DeliverProviderVerification;
use App\Models\User;
use Illuminate\Auth\Events\Verified;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

final class ProviderVerificationController
{
    public function verify(Request $request, string $id, string $hash): Response
    {
        abort_if($request->isMethod('HEAD'), 405, '', ['Allow' => 'GET']);

        $user = $request->user();
        abort_unless((string) $user->getKey() === $id, 403, 'The verification link belongs to another account.');

        $connection = $user->getConnection();
        $connection->transaction(function () use ($user, $hash, $connection): void {
            $account = User::query()->lockForUpdate()->find($user->getKey());
            abort_unless($account?->role === 'provider' && $account->status === 'active', 403);
            abort_unless(hash_equals(sha1($account->getEmailForVerification()), $hash), 403);

            if (! $account->hasVerifiedEmail()) {
                abort_unless($account->markEmailAsVerified(), 500, 'Email verification could not be saved.');
                $connection->afterCommit(fn () => event(new Verified($account)));
            }
        });

        return response()->noContent(204, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
    }

    public function resend(Request $request): Response
    {
        if ($request->all() !== []) {
            throw ValidationException::withMessages(['request' => 'The verification request must be empty.']);
        }

        if (! $request->user()->hasVerifiedEmail()) {
            DeliverProviderVerification::enqueue($request->user());
        }

        return response()->noContent(202, ['Cache-Control' => 'no-store']);
    }
}
