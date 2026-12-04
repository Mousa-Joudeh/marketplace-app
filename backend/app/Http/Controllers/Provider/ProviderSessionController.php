<?php

namespace App\Http\Controllers\Provider;

use App\Services\Auth\AccountSessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

final class ProviderSessionController
{
    public function index(Request $request, AccountSessions $sessions): JsonResponse
    {
        if (array_diff(array_keys($request->query()), ['page', 'per_page']) !== []) {
            throw ValidationException::withMessages(['query' => 'The query contains unsupported fields.']);
        }

        $query = validator($request->query(), [
            'page' => ['sometimes', 'required', 'integer', 'between:1,1000'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
        ])->validate();
        $page = $sessions->list($request->user(), $request->session()->getId(), (int) ($query['per_page'] ?? 20), (int) ($query['page'] ?? 1));

        return response()->json([
            'data' => $page->items(),
            'meta' => [
                'page' => $page->currentPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'last_page' => $page->lastPage(),
            ],
        ], 200, ['Cache-Control' => 'private, no-store']);
    }

    public function destroy(Request $request, string $session, AccountSessions $sessions): Response
    {
        $sessions->revoke($request->user(), $session, $request->session()->getId());

        return response()->noContent(204, ['Cache-Control' => 'private, no-store']);
    }
}
