<?php

namespace App\Jobs;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Transport\LogTransport;
use Illuminate\Queue\DatabaseQueue;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use LogicException;
use RuntimeException;
use Symfony\Component\Mailer\Transport\RoundRobinTransport;
use Throwable;

final class DeliverProviderVerification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [30, 120];

    public int $timeout = 30;

    public function __construct(private int $userId, private string $emailDigest) {}

    public static function enqueue(User $user): void
    {
        $queue = Queue::connection('database');

        if (! $queue instanceof DatabaseQueue || $queue->getDatabase() !== $user->getConnection()) {
            throw new LogicException('Provider verification requires a queue on the account database.');
        }

        $job = new self($user->getKey(), hash('sha256', $user->getEmailForVerification()));
        $queue->push($job->beforeCommit());
    }

    public function handle(): void
    {
        $user = User::query()->find($this->userId);

        if ($user?->role !== 'provider' || $user->status !== 'active' || $user->hasVerifiedEmail()
            || ! hash_equals($this->emailDigest, hash('sha256', $user->getEmailForVerification()))) {
            return;
        }

        try {
            $transport = Mail::mailer()->getSymfonyTransport();
            if ($transport instanceof LogTransport || $transport instanceof RoundRobinTransport) {
                throw new LogicException('Provider verification requires a non-logging mail transport.');
            }

            $user->sendEmailVerificationNotification();
        } catch (Throwable) {
            throw new RuntimeException('Provider verification email could not be delivered.');
        }
    }
}
