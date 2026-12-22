<?php

namespace App\Http\Controllers\Customer;

use App\Actions\Auth\CompleteEmailVerification;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Mail\Transport\LogTransport;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Mailer\Transport\RoundRobinTransport;
use Throwable;

final class VerificationController
{
    public function verify(Request $request, string $id, string $hash, CompleteEmailVerification $verification): Response
    {
        abort_if($request->isMethod('HEAD'), 405, '', ['Allow' => 'GET']);
        abort_unless((string) $request->user()->getKey() === $id, 403);

        $verification->execute($request->user(), 'customer', $hash);

        return response()->noContent(204, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
    }

    public function resend(Request $request): Response
    {
        if ($request->all() !== []) {
            throw ValidationException::withMessages(['request' => 'The verification request must be empty.']);
        }

        if (! $request->user()->hasVerifiedEmail()) {
            try {
                $transport = Mail::mailer()->getSymfonyTransport();
                abort_if($transport instanceof LogTransport || $transport instanceof RoundRobinTransport, 503);
                $request->user()->notify(new VerifyEmail);
            } catch (Throwable $error) {
                Log::warning('Customer verification email could not be sent.', ['exception_type' => $error::class]);
                abort(503, 'Verification email is temporarily unavailable.');
            }
        }

        return response()->noContent(202, ['Cache-Control' => 'no-store']);
    }
}
