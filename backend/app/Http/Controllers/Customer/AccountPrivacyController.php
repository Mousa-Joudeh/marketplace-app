<?php

namespace App\Http\Controllers\Customer;

use App\Http\Resources\Customer\AccountResource;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AccountPrivacyController
{
    public function show(Request $request): JsonResponse
    {
        return BookingController::privateJson(['data' => $request->user()->privacy_requests ?? (object) []]);
    }

    public function store(Request $request, string $type): JsonResponse
    {
        BookingController::validateFields($request->all(), []);
        $state = DB::transaction(function () use ($request, $type): array {
            $account = BookingController::lockCustomer($request);
            $states = $account->privacy_requests ?? [];
            $current = $states[$type] ?? [];
            if (($current['status'] ?? null) === 'pending') {
                return $current;
            }
            $states[$type] = $state = [
                'id' => (string) Str::ulid(), 'status' => 'pending', 'requested_at' => now('UTC')->toISOString(),
            ];
            $account->forceFill(['privacy_requests' => $states])->saveOrFail();
            BookingController::auditDownload('customer.privacy.'.$type.'.requested', $account, $request);

            return $state;
        }, 3);

        return BookingController::privateJson(['data' => $state], 202);
    }

    public function export(Request $request): JsonResponse
    {
        $filters = BookingController::filters($request, [
            'section' => ['sometimes', 'in:account,projects,bookings'],
        ]);

        return DB::transaction(function () use ($request, $filters): JsonResponse {
            $account = BookingController::lockCustomer($request);
            $state = $account->privacy_requests['export'] ?? [];
            abort_unless(($state['status'] ?? null) === 'approved' && isset($state['expires_at'])
                && now('UTC')->lt($state['expires_at']), 404);

            $section = $filters['section'] ?? 'account';
            $payload = match ($section) {
                'account' => (new AccountResource($account))->resolve($request),
                'projects' => $account->projects()->orderBy('id')->paginate($filters['per_page'] ?? 20, [
                    'id', 'title', 'brief', 'budget', 'status', 'planning', 'created_at', 'updated_at',
                ])->withQueryString()->toArray(),
                'bookings' => $account->bookings()->orderBy('id')->paginate($filters['per_page'] ?? 20, [
                    'reference', 'status', 'currency', 'total_amount', 'starts_at', 'ends_at', 'created_at',
                ])->withQueryString()->toArray(),
            };
            BookingController::auditDownload('customer.privacy.export.accessed', $account, $request);

            return BookingController::privateJson(['data' => $payload, 'section' => $section]);
        }, 3);
    }
}
