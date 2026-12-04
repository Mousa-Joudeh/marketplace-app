<?php

namespace App\Actions\Admin;

use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use App\Services\Auth\AccountSessions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

class UpdateUserStatus
{
    public function __construct(private RecordMarketplaceActivity $activity, private AccountSessions $sessions) {}

    public function execute(string $userId, int $adminId, string $status, string $reason): User
    {
        [$account, $previousStatus] = DB::transaction(function () use ($userId, $adminId, $status): array {
            $account = User::query()->lockForUpdate()->findOrFail($userId);

            abort_unless(in_array($account->role, ['customer', 'provider'], true), 409, 'Only customer and provider accounts can be managed here.');

            $previousStatus = $account->status;
            abort_if($previousStatus === $status, 409, 'The account already has this status.');

            $account->status = $status;
            if ($status === 'suspended' && $account->role === 'provider') {
                $account->setRememberToken(Str::random(60));
                $this->sessions->revokeAll($account);
            }
            abort_unless($account->save(), 500, 'The account status could not be saved.');
            $this->activity->record($status === 'suspended' ? 'account.suspended' : 'account.reactivated', 'users', $account, $adminId, $previousStatus, $status);

            return [$account, $previousStatus];
        }, 3);

        try {
            Log::channel('single')->info('User account status changed', [
                'admin_id' => $adminId,
                'user_id' => $account->getKey(),
                'previous_status' => $previousStatus,
                'new_status' => $status,
                'reason' => $reason,
            ]);
        } catch (Throwable) {
            error_log("Could not log account status change for user {$account->getKey()} by admin {$adminId}.");
        }

        return $account;
    }
}
