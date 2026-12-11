<?php

namespace App\Services\Customer;

use App\Models\AiSession;
use App\Models\User;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

final class TrialAi
{
    private const PLAN = 'customer_trial';

    private const TOOLS = ['customer_creative_assistant', 'customer_project_planner', 'customer_smart_discovery'];

    public function status(User $customer): array
    {
        $now = now('UTC');
        $entitlements = $customer->aiSubscriptions()->where('plan_code', self::PLAN)->where('status', 'active')
            ->where('price_amount', 0)->where('starts_at', '<=', $now)->where('ends_at', '>', $now)
            ->where('usage_limit', '>', 0)->limit(2)->get();
        $period = $entitlements->count() === 1 ? $entitlements->first() : null;
        if ($period === null) {
            return ['invocation_available' => false, 'trial' => null];
        }

        $used = $this->sessions($customer)->where('ai_subscription_id', $period->id)->count();

        return [
            'invocation_available' => false,
            'trial' => [
                'starts_at' => $period->starts_at->toISOString(), 'ends_at' => $period->ends_at->toISOString(),
                'limit' => $period->usage_limit, 'recorded_attempts' => $used, 'remaining' => max(0, $period->usage_limit - $used),
            ],
        ];
    }

    public function sessions(User $customer): HasMany
    {
        return $customer->aiSessions()->whereIn('tool_key', self::TOOLS);
    }

    public function feedback(User $actor, string $session, array $feedback): AiSession
    {
        return DB::transaction(function () use ($actor, $session, $feedback): AiSession {
            $customer = User::query()->where('role', 'customer')->where('status', 'active')
                ->lockForUpdate()->findOrFail($actor->id);
            $record = $this->sessions($customer)->lockForUpdate()->findOrFail($session);
            abort_unless($record->status === 'completed', 409, 'Only completed sessions can receive feedback.');
            $record->forceFill([
                'feedback_rating' => (int) $feedback['rating'], 'feedback_text' => $feedback['text'] ?? null,
            ]);
            if ($record->isDirty()) {
                $record->forceFill(['feedback_at' => now('UTC')])->saveOrFail();
            }

            return $record;
        }, 3);
    }
}
