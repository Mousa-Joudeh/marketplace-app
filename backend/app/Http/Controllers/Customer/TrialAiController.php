<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\TrialAiRequest;
use App\Models\AiSession;
use App\Services\Customer\TrialAi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class TrialAiController
{
    public function status(Request $request, TrialAi $trial): JsonResponse
    {
        return BookingController::privateJson(['data' => $trial->status($request->user())]);
    }

    public function index(Request $request, TrialAi $trial): JsonResponse
    {
        $filters = BookingController::filters($request, ['project_id' => ['sometimes', 'integer', 'min:1']]);
        $query = $trial->sessions($request->user());
        if (isset($filters['project_id'])) {
            $project = $request->user()->projects()->findOrFail($filters['project_id'], ['id']);
            $query->where('project_id', $project->id);
        }

        return BookingController::privateJson($query->orderByDesc('created_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString()->through($this->summary(...)));
    }

    public function show(Request $request, TrialAi $trial, string $session): JsonResponse
    {
        $record = $trial->sessions($request->user())->findOrFail($session);
        $text = $record->output['text'] ?? null;

        return BookingController::privateJson(['data' => $this->summary($record) + [
            'result_text' => $record->status === 'completed' && is_string($text) ? mb_substr($text, 0, 12000) : null,
        ]]);
    }

    public function feedback(TrialAiRequest $request, TrialAi $trial, string $session): JsonResponse
    {
        return BookingController::privateJson(['data' => $this->summary($trial->feedback($request->user(), $session, $request->validated()))]);
    }

    private function summary(AiSession $record): array
    {
        return [
            'id' => (string) $record->id, 'tool' => $record->tool_key, 'title' => $record->title,
            'status' => $record->status, 'project_id' => $record->project_id === null ? null : (string) $record->project_id,
            'conversation_root_id' => $record->conversation_root_id === null ? null : (string) $record->conversation_root_id,
            'turn_index' => $record->turn_index, 'created_at' => $record->created_at?->toISOString(),
            'feedback' => $record->feedback_at === null ? null : [
                'rating' => $record->feedback_rating, 'text' => $record->feedback_text, 'at' => $record->feedback_at->toISOString(),
            ],
        ];
    }
}
