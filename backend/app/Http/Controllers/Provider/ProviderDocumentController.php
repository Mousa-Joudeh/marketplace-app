<?php

namespace App\Http\Controllers\Provider;

use App\Http\Requests\Provider\StoreProviderDocumentRequest;
use App\Services\Provider\ProviderEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class ProviderDocumentController
{
    public function store(StoreProviderDocumentRequest $request, ProviderEvidence $evidence): JsonResponse
    {
        $document = $evidence->store($request->user(), $request->validated('type'), $request->file('file'));

        return response()->json(['data' => $document], 201, ['Cache-Control' => 'private, no-store']);
    }

    public function destroy(Request $request, string $document, ProviderEvidence $evidence): Response
    {
        $evidence->delete($request->user(), $document);

        return response()->noContent(204, ['Cache-Control' => 'private, no-store']);
    }
}
