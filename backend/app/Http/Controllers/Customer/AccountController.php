<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\AccountSettingsRequest;
use App\Http\Resources\Customer\AccountResource;
use App\Models\User;
use App\Services\Auth\AccountSessions;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Mail\Transport\LogTransport;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Mailer\Transport\RoundRobinTransport;
use Throwable;

final class AccountController
{
    public function show(Request $request): JsonResponse
    {
        return $this->response($request->user());
    }

    public function update(AccountSettingsRequest $request): JsonResponse
    {
        $customer = DB::transaction(function () use ($request): User {
            $account = BookingController::lockCustomer($request);
            $fields = $request->validated();
            if (isset($fields['first_name'], $fields['last_name'])) {
                $fields['name'] = $fields['first_name'].' '.$fields['last_name'];
            }
            foreach (['privacy_preferences', 'notification_preferences'] as $name) {
                if (isset($fields[$name])) {
                    $fields[$name] = array_replace($account->{$name} ?? [], $fields[$name]);
                }
            }
            $account->forceFill($fields)->saveOrFail();

            return $account;
        }, 3);

        return $this->response($customer);
    }

    public function requestEmail(AccountSettingsRequest $request): Response
    {
        $address = $request->validated('email');
        $token = bin2hex(random_bytes(32));
        DB::transaction(function () use ($request, $address, $token): void {
            $account = BookingController::lockCustomer($request);
            $this->assertAddressAvailable($address, $account);
            $account->forceFill([
                'pending_email' => $address,
                'pending_email_token_digest' => hash('sha256', $token),
                'pending_email_expires_at' => now('UTC')->addMinutes(20),
            ])->saveOrFail();
        }, 3);

        try {
            $transport = Mail::mailer()->getSymfonyTransport();
            abort_if($transport instanceof LogTransport || $transport instanceof RoundRobinTransport, 503);
            Mail::raw("Use this one-time code in your signed-in Capture account within 20 minutes:\n\n".$token,
                fn ($mail) => $mail->to($address)->subject('Confirm your Capture email change'));
        } catch (Throwable) {
            DB::transaction(function () use ($request, $token): void {
                $account = BookingController::lockCustomer($request);
                if ($account->pending_email_token_digest === hash('sha256', $token)) {
                    $account->forceFill($this->clearPending())->saveOrFail();
                }
            }, 3);
            abort(503, 'Email change delivery is temporarily unavailable.');
        }

        return response()->noContent(202, ['Cache-Control' => 'private, no-store']);
    }

    public function confirmEmail(AccountSettingsRequest $request, AccountSessions $sessions): Response
    {
        try {
            DB::transaction(function () use ($request, $sessions): void {
                $account = BookingController::lockCustomer($request);
                $digest = hash('sha256', $request->validated('token'));
                abort_unless(
                    $account->pending_email !== null && $account->pending_email_expires_at?->isFuture()
                    && is_string($account->pending_email_token_digest) && hash_equals($account->pending_email_token_digest, $digest),
                    422, 'The email change code is invalid or expired.',
                );
                $this->assertAddressAvailable($account->pending_email, $account);
                Password::broker(config('fortify.passwords'))->deleteToken($account);
                $account->forceFill($this->clearPending() + [
                    'email' => $account->pending_email,
                    'email_verified_at' => now('UTC'),
                ]);
                $account->setRememberToken(Str::random(60));
                $account->saveOrFail();
                $sessions->revokeAll($account);
                BookingController::auditDownload('customer.email.changed', $account, $request);
            }, 3);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['email' => 'This email address is unavailable.']);
        }

        $request->session()->invalidate();
        $request->session()->regenerateToken();
        auth('web')->logoutCurrentDevice();

        return response()->noContent(204, ['Cache-Control' => 'private, no-store']);
    }

    private function assertAddressAvailable(string $address, User $account): void
    {
        if (User::withTrashed()->where('email', $address)->exists() || strcasecmp($address, $account->email) === 0) {
            throw ValidationException::withMessages(['email' => 'This email address is unavailable.']);
        }
    }

    private function clearPending(): array
    {
        return ['pending_email' => null, 'pending_email_token_digest' => null, 'pending_email_expires_at' => null];
    }

    private function response(User $account): JsonResponse
    {
        return (new AccountResource($account))->response()->setStatusCode(200)->header('Cache-Control', 'private, no-store');
    }
}
