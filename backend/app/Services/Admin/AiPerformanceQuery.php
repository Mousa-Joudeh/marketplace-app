<?php

namespace App\Services\Admin;

use App\Models\AiSession;
use App\Models\AiSubscription;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;

class AiPerformanceQuery
{
    public const INCLUDE = 'ai_performance';

    private const RETURNING_BUCKET = 'returning';

    public function report(ReportingPeriod $period, bool $includePerformance): array
    {
        $window = $period->currentWindow();
        $sessions = $this->sessionGroups($window);
        $subscriptions = $this->subscriptionGroups($window);
        $report = [
            'date_from' => $period->start->toDateString(),
            'date_to' => $period->end->toDateString(),
            'timezone' => BookingCreationWindow::TIMEZONE,
            'sessions' => [
                'count' => $sessions->sum('count'),
                'input_tokens' => $sessions->sum('input_tokens'),
                'output_tokens' => $sessions->sum('output_tokens'),
                'by_tool_and_status' => $sessions,
            ],
            'subscriptions_started' => [
                'count' => $subscriptions->sum('count'),
                'by_plan_and_status' => $subscriptions,
            ],
        ];

        if ($includePerformance) {
            $report[self::INCLUDE] = $this->performance(
                $period, $window, $report['sessions']['count'], $report['subscriptions_started']['count'],
            );
        }

        return $report;
    }

    private function sessionGroups(BookingCreationWindow $window): Collection
    {
        return $this->sessions($window)
            ->select('tool_key', 'status')
            ->selectRaw('COUNT(*) AS session_count, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens')
            ->groupBy('tool_key', 'status')
            ->orderByDesc('session_count')->orderBy('tool_key')->orderBy('status')
            ->get()
            ->map(fn (object $row): array => [
                'tool_key' => $row->tool_key,
                'status' => $row->status,
                'count' => (int) $row->session_count,
                'input_tokens' => $row->input_tokens === null ? null : (int) $row->input_tokens,
                'output_tokens' => $row->output_tokens === null ? null : (int) $row->output_tokens,
            ]);
    }

    private function subscriptionGroups(BookingCreationWindow $window): Collection
    {
        return $this->subscriptions($window)
            ->select('plan_code', 'status')
            ->selectRaw('COUNT(*) AS period_count')
            ->groupBy('plan_code', 'status')
            ->orderByDesc('period_count')->orderBy('plan_code')->orderBy('status')
            ->get()
            ->map(fn (object $row): array => [
                'plan_code' => $row->plan_code,
                'status' => $row->status,
                'count' => (int) $row->period_count,
            ]);
    }

    private function performance(ReportingPeriod $period, BookingCreationWindow $current, int $sessionCount, int $subscriptionCount): array
    {
        $previous = $period->previousWindow();
        $days = $period->days();
        $sessionsByDay = $this->dailyCounts($this->sessions($current), 'created_at', $days);
        $firstRecordedByDay = $this->dailyCounts($this->firstRecordedSessions($current), 'first_created_at', $days, $current->from);

        // The first-session query emits one row per distinct user in the period.
        $uniqueUsers = array_sum($firstRecordedByDay);
        $returningUsers = (int) ($firstRecordedByDay[self::RETURNING_BUCKET] ?? 0);
        $previousUsers = $this->firstRecordedSessions($previous)
            ->selectRaw('COUNT(*) AS unique_users, COUNT(CASE WHEN first_created_at < ? THEN 1 END) AS returning_users', [$previous->from->utc()])
            ->first();

        $previousSessionCount = $this->sessions($previous)->count();
        $currentMetrics = $this->periodMetrics($sessionCount, $uniqueUsers, $returningUsers, $subscriptionCount);
        $previousMetrics = $this->periodMetrics(
            $previousSessionCount,
            (int) $previousUsers->unique_users,
            (int) $previousUsers->returning_users,
            $this->subscriptions($previous)->count(),
        );

        $metrics = [];
        foreach ($currentMetrics as $id => $value) {
            $prior = $previousMetrics[$id];
            $change = $value === null || $prior === null ? null : $value - $prior;
            $metrics[$id] = [
                'availability' => $value === null ? 'not_applicable' : 'available',
                'current' => ['value' => is_float($value) ? round($value, 2) : $value],
                'previous' => ['value' => is_float($prior) ? round($prior, 2) : $prior],
                'absolute_change' => is_float($change) ? round($change, 2) : $change,
                'percent_change' => $change === null || $prior == 0 ? null : round(100 * $change / $prior, 2),
            ];
        }

        return [
            'as_of' => $period->asOf->utc()->format(BookingCreationWindow::FILTER_FORMAT),
            'is_partial' => $period->isPartial,
            'population_note' => 'Counts reflect recorded AI sessions, not individual requests or execution attempts. First-recorded and returning users are based on retained session history. Subscription starts count periods, regardless of payment or entitlement.',
            'metrics' => $metrics,
            'daily' => array_map(function (CarbonImmutable $day) use ($sessionsByDay, $firstRecordedByDay): array {
                $date = $day->toDateString();

                return [
                    'date' => $date,
                    'ai_sessions' => (int) ($sessionsByDay[$date] ?? 0),
                    'new_ai_users' => (int) ($firstRecordedByDay[$date] ?? 0),
                ];
            }, $days),
        ];
    }

    private function periodMetrics(int $sessions, int $unique, int $returning, int $subscriptions): array
    {
        return [
            KpiRegistry::AI_SESSIONS => $sessions,
            'unique_ai_users' => $unique,
            'average_ai_sessions_per_user' => $unique === 0 ? null : $sessions / $unique,
            'new_ai_users' => $unique - $returning,
            'returning_ai_users' => $returning,
            'new_ai_subscriptions' => $subscriptions,
        ];
    }

    private function firstRecordedSessions(BookingCreationWindow $window): Builder
    {
        $activeUsers = $this->sessions($window)->select('user_id')->distinct();
        $firstSessions = AiSession::query()->toBase()
            ->where('created_at', '<', $window->until->utc())
            ->whereIn('user_id', $activeUsers)
            ->select('user_id')
            ->selectRaw('MIN(created_at) AS first_created_at')
            ->groupBy('user_id');

        return $firstSessions->getConnection()->query()->fromSub($firstSessions, 'first_sessions');
    }

    /** @param list<CarbonImmutable> $days */
    private function dailyCounts(Builder $query, string $column, array $days, ?CarbonImmutable $returningBefore = null): array
    {
        $cases = [];
        $bindings = [];
        if ($returningBefore !== null) {
            $cases[] = "WHEN {$column} < ? THEN ?";
            $bindings[] = $returningBefore->utc();
            $bindings[] = self::RETURNING_BUCKET;
        }

        foreach ($days as $day) {
            $cases[] = "WHEN {$column} < ? THEN ?";
            $bindings[] = ReportingPeriod::localBoundary($day->addDay())->utc();
            $bindings[] = $day->toDateString();
        }

        return $query->selectRaw('CASE '.implode(' ', $cases).' END AS local_date, COUNT(*) AS total', $bindings)
            ->groupBy('local_date')->pluck('total', 'local_date')->all();
    }

    private function sessions(BookingCreationWindow $window): Builder
    {
        return AiSession::query()->toBase()
            ->where('created_at', '>=', $window->from->utc())->where('created_at', '<', $window->until->utc());
    }

    private function subscriptions(BookingCreationWindow $window): Builder
    {
        return AiSubscription::query()->toBase()
            ->where('starts_at', '>=', $window->from->utc())->where('starts_at', '<', $window->until->utc());
    }
}
