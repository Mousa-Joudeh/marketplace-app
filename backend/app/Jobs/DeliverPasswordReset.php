<?php

namespace App\Jobs;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Transport\LogTransport;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use RuntimeException;
use SensitiveParameter;
use Symfony\Component\Mailer\Transport\RoundRobinTransport;
use Throwable;

final class DeliverPasswordReset implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [30, 120];

    public int $timeout = 30;

    public function __construct(
        private int $userId,
        private string $emailDigest,
        #[SensitiveParameter] private string $token,
    ) {}

    public function handle(): void
    {
        try {
            $user = User::query()->find($this->userId);

            if ($user === null || ! hash_equals($this->emailDigest, hash('sha256', $user->email))
                || ! Password::broker(config('fortify.passwords'))->tokenExists($user, $this->token)) {
                return;
            }

            $transport = Mail::mailer()->getSymfonyTransport();
            if ($transport instanceof LogTransport || $transport instanceof RoundRobinTransport) {
                throw new RuntimeException('Password recovery requires a non-logging mail transport.');
            }

            $user->sendPasswordResetNotification($this->token);
        } catch (Throwable) {
            throw new RuntimeException('Password reset email could not be delivered.');
        }
    }
}
