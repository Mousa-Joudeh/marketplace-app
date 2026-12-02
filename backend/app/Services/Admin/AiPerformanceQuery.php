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
        $sessionsByDay = $this->sessionCountsByDay($current, $days);
        $firstRecordedByDay = $this->firstRecordedCountsByDay($current, $days);
        $currentUsers = $this->userCountsFromDaily($firstRecordedByDay);
        $previousUsers = $this->userCounts($previous);
        $currentMetrics = $this->periodMetrics($sessionCount, $currentUsers['unique'], $currentUsers['returning'], $subscriptionCount);
        $previousMetrics = $this->periodMetrics(
            $this->sessionCount($previous),
            $previousUsers['unique'],
            $previousUsers['returning'],
            $this->subscriptionCount($previous),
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
            'average_ai_sessions_per_user' => $this->sessionsPerUser($sessions, $unique),
            'new_ai_users' => $unique - $returning,
            'returning_ai_users' => $returning,
            'new_ai_subscriptions' => $subscriptions,
        ];
    }

    public function sessionCount(BookingCreationWindow $window): int
    {
        return $this->sessions($window)->count();
    }

    public function subscriptionCount(BookingCreationWindow $window): int
    {
        return $this->subscriptions($window)->count();
    }

    public function distinctUsers(BookingCreationWindow $window): int
    {
        return $this->sessions($window)->distinct()->count('user_id');
    }

    public function sessionsPerUser(int $sessions, int $unique): int|float|null
    {
        return $unique === 0 ? null : $sessions / $unique;
    }

    public function countsByTool(BookingCreationWindow $window): array
    {
        return $this->sessions($window)->select('tool_key')->selectRaw('COUNT(*) AS total')
            ->groupBy('tool_key')->orderByDesc('total')->orderBy('tool_key')->get()
            ->map(fn (object $row): array => ['tool_key' => $row->tool_key, 'count' => (int) $row->total])->all();
    }

    public function sessionCountsByDay(BookingCreationWindow $window, array $days): array
    {
        return $this->dailyCounts($this->sessions($window), 'created_at', $days);
    }

    public function firstRecordedCountsByDay(BookingCreationWindow $window, array $days): array
    {
        return $this->dailyCounts($this->firstRecordedSessions($window), 'first_created_at', $days, $window->from);
    }

    public function userCountsFromDaily(array $counts): array
    {
        return $this->classifyUsers(array_sum($counts), (int) ($counts[self::RETURNING_BUCKET] ?? 0));
    }

    public function userCounts(BookingCreationWindow $window): array
    {
        $users = $this->firstRecordedSessions($window)
            ->selectRaw('COUNT(*) AS unique_users, COUNT(CASE WHEN first_created_at < ? THEN 1 END) AS returning_users', [$window->from->utc()])
            ->first();

        return $this->classifyUsers((int) $users->unique_users, (int) $users->returning_users);
    }

    private function classifyUsers(int $unique, int $returning): array
    {
        return ['unique' => $unique, 'new' => $unique - $returning, 'returning' => $returning];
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
