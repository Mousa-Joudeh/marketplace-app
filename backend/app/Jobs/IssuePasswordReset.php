<?php

namespace App\Jobs;

use App\Models\User;
use Illuminate\Auth\Passwords\DatabaseTokenRepository;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\DatabaseQueue;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use SensitiveParameter;
use Throwable;

final class IssuePasswordReset implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [30, 120];

    public int $timeout = 30;

    public function __construct(#[SensitiveParameter] private string $email) {}

    public function handle(): void
    {
        try {
            $connection = (new User)->getConnection();
            $queue = Queue::connection('database');
            $broker = Password::broker(config('fortify.passwords'));
            $repository = $broker->getRepository();
            if (! $queue instanceof DatabaseQueue || $queue->getDatabase() !== $connection
                || ! $repository instanceof DatabaseTokenRepository || $repository->getConnection() !== $connection) {
                throw new RuntimeException('Password recovery requires one account, broker and queue connection.');
            }

            $connection->transaction(function () use ($broker, $queue): void {
                $account = User::query()->where('email', $this->email)->lockForUpdate()->first();
                if ($account === null) {
                    return;
                }

                $broker->sendResetLink(['email' => $this->email], function (User $user, #[SensitiveParameter] string $token) use ($queue): void {
                    $delivery = new DeliverPasswordReset($user->id, hash('sha256', $user->email), $token);
                    $queue->push($delivery->beforeCommit());
                });
            });
        } catch (Throwable) {
            throw new RuntimeException('Password reset token issuance failed.');
        }
    }
}
