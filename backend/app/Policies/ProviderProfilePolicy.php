<?php

namespace App\Policies;

use App\Models\ProviderProfile;
use App\Models\User;

final class ProviderProfilePolicy
{
    public function viewApplication(User $user, ProviderProfile $profile): bool
    {
        return $user->role === 'provider' && $user->status === 'active' && $user->id === $profile->user_id;
    }

    public function updateApplication(User $user, ProviderProfile $profile): bool
    {
        return $this->viewApplication($user, $profile) && $user->hasVerifiedEmail();
    }

    public function inspectApplication(User $user, ProviderProfile $profile): bool
    {
        return $user->can('access-admin');
    }
}
