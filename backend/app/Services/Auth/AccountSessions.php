<?php

namespace App\Services\Auth;

use App\Models\DatabaseSession;
use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final class AccountSessions
{
    public function list(User $user, string $current, int $perPage, int $page): LengthAwarePaginator
    {
        return $this->active($user)->orderByDesc('last_activity')->orderBy('id')
            ->paginate($perPage, ['id', 'last_activity'], 'page', $page)
            ->through(fn (DatabaseSession $session): array => [
                'reference' => rtrim(strtr(Crypt::encryptString(json_encode([
                    'id' => $session->getKey(),
                    'owner' => $user->getKey(),
                    'expires' => now()->addMinutes(15)->timestamp,
                ], JSON_THROW_ON_ERROR)), '+/', '-_'), '='),
                'last_active_at' => Carbon::createFromTimestampUTC($session->last_activity)->toISOString(),
                'is_current' => $session->getKey() === $current,
            ]);
    }

    public function revoke(User $user, string $reference, string $current): void
    {
        try {
            $session = json_decode(Crypt::decryptString(strtr($reference, '-_', '+/')), true, 4, JSON_THROW_ON_ERROR);
        } catch (DecryptException|JsonException) {
            abort(404);
        }

        abort_unless(is_array($session)
            && ($session['owner'] ?? null) === $user->getKey()
            && is_int($session['expires'] ?? null) && $session['expires'] > now()->timestamp
            && is_string($session['id'] ?? null), 404);

        abort_if($session['id'] === $current, 409, 'Use logout to end the current session.');
        $user->getConnection()->transaction(function () use ($user, $session): void {
            $account = $user->newQuery()->lockForUpdate()->findOrFail($user->getKey());
            abort_unless($account->status === 'active', 403);
            abort_unless($this->active($account)->whereKey($session['id'])->delete() === 1, 404);

            $account->setRememberToken(Str::random(60));
            abort_unless($account->save(), 500, 'The session could not be revoked.');
        });
    }

    public function revokeAll(User $user): void
    {
        $this->owned($user)->delete();
    }

    private function active(User $user): Builder
    {
        return $this->owned($user)->where('last_activity', '>=', now()->subMinutes(config('session.lifetime'))->timestamp);
    }

    private function owned(User $user): Builder
    {
        $connection = $user->getConnection();
        abort_unless(DB::connection(config('session.connection')) === $connection
            && (config('session.driver') === 'database' || (app()->environment('testing') && config('session.driver') === 'array')),
            503, 'Account session storage is unavailable.');

        return (new DatabaseSession)
            ->setConnection($connection->getName())
            ->setTable(config('session.table'))
            ->newQuery()->where('user_id', $user->getKey());
    }
}
