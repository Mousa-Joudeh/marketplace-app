<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Admin\ReviewProvider;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ListProvidersRequest;
use App\Http\Requests\Admin\MarketplacePopulationFilters;
use App\Http\Requests\Admin\ReviewProviderRequest;
use App\Http\Requests\Admin\ShowAdminRecordRequest;
use App\Models\ProviderProfile;
use App\Services\Admin\AdminNavigation;
use App\Services\Admin\MarketplacePerformanceQuery;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;

class ProviderController extends Controller
{
    public function index(ListProvidersRequest $request, MarketplacePerformanceQuery $performance): JsonResponse
    {
        $filters = $request->validated();
        $metric = $filters['marketplace_metric'] ?? null;
        $approvalStatus = $filters['status'] ?? ($metric === null ? 'pending' : 'all');
        $accountStatus = $filters['account_status'] ?? null;
        $search = $filters['search'] ?? null;

        $query = ProviderProfile::query();
        if ($metric !== null) {
            $window = isset($filters['period_from']) ? MarketplacePopulationFilters::window($filters) : null;
            $performance->providers($query, $metric, $window);
        }

        if ($approvalStatus !== 'all') {
            $query->where('approval_status', $approvalStatus);
        }

        if ($accountStatus !== null) {
            $query->whereHas('user', fn (Builder $user) => $user->where('status', $accountStatus));
        }

        if ($search !== null) {
            $pattern = '%'.strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';

            $query->where(function (Builder $profile) use ($pattern): void {
                $profile->whereRaw("display_name LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("city LIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        $providers = $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(15, ['id', 'display_name', 'city', 'approval_status', 'created_at'])
            ->appends($filters);

        return response()->json($providers);
    }

    public function show(ShowAdminRecordRequest $request, string $provider): JsonResponse
    {
        if ($request->isPreview()) {
            $profile = ProviderProfile::query()->with('user:id,status')->findOrFail($provider, [
                'id', 'user_id', 'display_name', 'city', 'approval_status',
            ]);
            $account = $profile->user;

            return response()->json(['data' => [
                ...AdminNavigation::related('providers', $profile, $profile->display_name),
                'status' => $profile->approval_status,
                'city' => $profile->city,
                'account_status' => $account?->status,
                'related' => ['account' => $account ? AdminNavigation::related('users', $account, 'Provider account') : null],
            ]])->header('Cache-Control', 'private, no-store');
        }

        $profile = ProviderProfile::query()->findOrFail($provider);

        return response()->json([
            'data' => $profile->only([
                'id',
                'display_name',
                'slug',
                'city',
                'district',
                'public_address',
                'tagline',
                'bio',
                'logo_path',
                'cover_path',
                'instagram_url',
                'approval_status',
                'created_at',
            ]),
        ]);
    }

    public function review(ReviewProviderRequest $request, ReviewProvider $review, string $provider): JsonResponse
    {
        $decision = $request->validated();
        $profile = $review->execute(
            $provider,
            $request->user()->getAuthIdentifier(),
            $decision['status'],
            $decision['reason'],
            isset($decision['application_revision']) ? (int) $decision['application_revision'] : null,
        );

        return response()->json([
            'data' => $profile->only(['id', 'approval_status']),
        ]);
    }
}
