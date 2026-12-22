<?php

namespace App\Http\Controllers\Provider;

use App\Actions\Auth\CompleteEmailVerification;
use App\Jobs\DeliverProviderVerification;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

final class ProviderVerificationController
{
    public function verify(Request $request, string $id, string $hash, CompleteEmailVerification $verification): Response
    {
        abort_if($request->isMethod('HEAD'), 405, '', ['Allow' => 'GET']);

        $user = $request->user();
        abort_unless((string) $user->getKey() === $id, 403, 'The verification link belongs to another account.');

        $verification->execute($user, 'provider', $hash);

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
