<?php

namespace App\Http\Controllers\Admin;

use App\Models\MarketplaceActivityEvent;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class CustomerPrivacyController
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'type' => ['required', Rule::in(['export', 'deletion'])],
            'page' => ['sometimes', 'integer', 'between:1,1000'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ]);
        $type = $filters['type'];
        $page = User::query()->where('role', 'customer')->where('privacy_requests->'.$type.'->status', 'pending')
            ->orderBy('id')->paginate($filters['per_page'] ?? 20, ['id', 'privacy_requests'])->withQueryString()
            ->through(fn (User $customer) => ['customer_id' => (string) $customer->id, 'request' => $customer->privacy_requests[$type]]);

        return response()->json($page, 200, ['Cache-Control' => 'private, no-store']);
    }

    public function decide(Request $request, string $customer, string $type): JsonResponse
    {
        $decision = $request->validate([
            'request_id' => ['required', 'ulid'],
            'decision' => ['required', Rule::in($type === 'export' ? ['approved', 'rejected'] : ['acknowledged', 'rejected'])],
        ]);
        $state = DB::transaction(function () use ($request, $customer, $type, $decision): array {
            abort_unless(User::query()->whereKey($request->user()->id)->where('role', 'admin')
                ->where('status', 'active')->sharedLock()->first(['id']), 403);
            $account = User::query()->where('role', 'customer')->lockForUpdate()->findOrFail($customer);
            $states = $account->privacy_requests ?? [];
            $current = $states[$type] ?? [];
            abort_unless(($current['id'] ?? null) === $decision['request_id'], 404);
            abort_unless($current['status'] === 'pending', 409);
            $current['status'] = $decision['decision'];
            $current['decided_at'] = now('UTC')->toISOString();
            if ($current['status'] === 'approved') {
                $current['expires_at'] = now('UTC')->addDay()->toISOString();
            }
            $states[$type] = $current;
            $account->forceFill(['privacy_requests' => $states])->saveOrFail();

            (new MarketplaceActivityEvent)->forceFill([
                'event_type' => 'admin.customer_privacy.'.$type.'.decided',
                'actor_id' => $request->user()->id, 'subject_type' => 'users', 'subject_id' => $account->id,
                'occurred_at' => now('UTC'), 'metadata' => ['request_id' => $current['id'], 'status' => $current['status']],
            ])->saveOrFail();

            return $current;
        }, 3);

        return response()->json(['data' => $state], 200, ['Cache-Control' => 'private, no-store']);
    }
}
