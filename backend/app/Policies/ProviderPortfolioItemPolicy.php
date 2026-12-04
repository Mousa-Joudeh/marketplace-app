<?php

namespace App\Policies;

use App\Models\ProviderPortfolioItem;
use App\Models\ProviderProfile;
use App\Models\User;

final class ProviderPortfolioItemPolicy
{
    public function mutate(User $owner, ProviderPortfolioItem $item, ProviderProfile $profile): bool
    {
        return $owner->id === $profile->user_id && $item->provider_profile_id === $profile->id;
    }
}
