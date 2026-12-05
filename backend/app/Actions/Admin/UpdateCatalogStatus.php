<?php

namespace App\Actions\Admin;

use App\Models\Package;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use App\Services\Catalog\CatalogReadiness;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class UpdateCatalogStatus
{
    public function __construct(private RecordMarketplaceActivity $activity, private CatalogReadiness $readiness) {}

    /** @param class-string<Space|Service|Package> $model */
    public function execute(string $model, string $itemId, int $adminId, string $status, ?string $reason): Space|Service|Package
    {
        $ownerId = $model::query()->findOrFail($itemId, ['provider_profile_id'])->provider_profile_id;
        [$listing, $previousStatus] = DB::transaction(function () use ($model, $itemId, $adminId, $status, $ownerId): array {
            $provider = ProviderProfile::withTrashed()->lockForUpdate()->find($ownerId);
            $account = $provider?->user()->sharedLock()->first();
            $listing = $model::query()->where('provider_profile_id', $ownerId)->lockForUpdate()->findOrFail($itemId);
            $previousStatus = $listing->status;
            $allowed = match ($status) {
                'published' => in_array($previousStatus, ['draft', 'hidden'], true),
                'hidden' => $previousStatus === 'published',
                default => false,
            };

            abort_unless($allowed, 409, 'This catalog status transition is not allowed.');

            if ($status === 'published') {
                $this->ensurePublishable($listing, $provider, $account);
                if ($listing->provider_managed) {
                    abort_unless($account->hasVerifiedEmail(), 409, 'The provider email must be verified before publishing.');
                    $this->readiness->ensurePublishable($listing);
                }
            }

            $listing->status = $status;
            abort_unless($listing->save(), 500, 'The catalog status could not be saved.');
            $this->activity->record('catalog.'.$status, $listing->getTable(), $listing, $adminId, $previousStatus, $status);

            return [$listing, $previousStatus];
        }, 3);

        try {
            Log::channel('single')->info('Catalog status changed', [
                'admin_id' => $adminId,
                'type' => $listing->getTable(),
                'item_id' => $listing->getKey(),
                'previous_status' => $previousStatus,
                'new_status' => $status,
                'reason' => $reason,
            ]);
        } catch (Throwable) {
            error_log("Could not log catalog status change for {$listing->getTable()}/{$listing->getKey()} by admin {$adminId}.");
        }

        return $listing;
    }

    private function ensurePublishable(Space|Service|Package $listing, ?ProviderProfile $provider, ?User $account): void
    {
        abort_unless($provider?->approval_status === 'approved' && ! $provider->trashed(), 409, 'The provider must be approved before publishing.');

        abort_unless($account?->status === 'active', 409, 'The provider account must be active before publishing.');
        abort_unless($account->role === 'provider', 409, 'The linked account must have the provider role before publishing.');

        $category = $listing->category()->sharedLock()->first();
        abort_unless($category?->is_active, 409, 'The category must be active before publishing.');
    }
}
