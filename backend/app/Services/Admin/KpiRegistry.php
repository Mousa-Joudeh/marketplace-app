<?php

namespace App\Services\Admin;

class KpiRegistry
{
    public const NEW_BOOKINGS = 'new_bookings';

    public const AI_SESSIONS = 'ai_sessions';

    public const AI_PERFORMANCE_SOURCE = [
        'endpoint' => '/api/admin/ai/operations',
        'query' => ['include' => AiPerformanceQuery::INCLUDE],
    ];

    private const AI_DEFINITIONS = [
        'unique_ai_users' => [
            'Unique AI users', 'Distinct users with at least one recorded AI session created in the period, across all tools and statuses.',
            'users', 'created_at',
        ],
        'average_ai_sessions_per_user' => [
            'Average AI sessions per user', 'Recorded sessions divided by distinct users with a session created in the same period. Undefined when there are no users.',
            'sessions_per_user', 'created_at',
        ],
        'new_ai_users' => [
            'First-recorded AI Users', 'Distinct users whose earliest retained AI session was created in the period.',
            'users', 'first_session.created_at',
        ],
        'returning_ai_users' => [
            'Returning AI users', 'Distinct users with a recorded session created in the period and an earlier session created before it.',
            'users', 'created_at',
        ],
        'new_ai_subscriptions' => [
            'AI Subscription Periods Started', 'Count of subscription periods with a start date in the period, across all recorded statuses.',
            'subscription_periods', 'starts_at',
        ],
    ];

    public const BOOKING_PERFORMANCE_SOURCE = [
        'endpoint' => '/api/admin/analytics',
        'query' => ['include' => BookingPerformanceQuery::INCLUDE],
    ];

    public const MARKETPLACE_ENDPOINT = '/api/admin/analytics/marketplace';

    private const MARKETPLACE_DEFINITIONS = [
        'new_customer_accounts' => [
            'New customer accounts', 'Count of current, non-deleted customer accounts created within the period.',
            'customers', 'period', 'users.created_at', '/users',
        ],
        'booking_customers' => [
            'Booking customers', 'Distinct current, non-deleted customer accounts with a booking created within the period, across all booking statuses.',
            'customers', 'period', 'bookings.created_at', '/users',
        ],
        'returning_customers' => [
            'Returning customers', 'Booking customers with at least one booking created before the start of the period.',
            'customers', 'period', 'bookings.created_at', '/users',
        ],
        'new_provider_profiles' => [
            'New provider profiles', 'Count of non-deleted provider profiles created within the period, across all approval statuses.',
            'providers', 'period', 'provider_profiles.created_at', '/providers',
        ],
        'approved_active_providers' => [
            'Approved and active providers', 'Count of non-deleted approved provider profiles with a non-deleted, active provider account.',
            'providers', 'snapshot', null, '/providers',
        ],
        'providers_receiving_bookings' => [
            'Providers receiving bookings', 'Distinct non-deleted provider profiles with a booking created within the period, across all booking and provider statuses.',
            'providers', 'period', 'bookings.created_at', '/providers',
        ],
        'providers_without_published_listings' => [
            'Providers without published listings', 'Approved and active providers without a non-deleted published space, service, or package, regardless of category eligibility.',
            'providers', 'snapshot', null, '/providers',
        ],
        'eligible_published_spaces' => [
            'Eligible published spaces', 'Non-deleted published spaces with an approved active provider and a non-deleted active category.',
            'spaces', 'snapshot', null, '/spaces',
        ],
        'eligible_published_services' => [
            'Eligible published services', 'Non-deleted published services with an approved active provider and a non-deleted active category.',
            'services', 'snapshot', null, '/services',
        ],
        'eligible_published_packages' => [
            'Eligible published packages', 'Non-deleted published packages with an approved active provider and a non-deleted active category.',
            'packages', 'snapshot', null, '/packages',
        ],
    ];

    private const DEFINITIONS = [
        self::NEW_BOOKINGS => [
            'label' => 'New bookings',
            'category' => 'bookings',
            'definition' => 'Count of bookings created during the reporting period, regardless of status.',
            'unit' => 'bookings',
            'scope' => 'period',
            'date_basis' => 'created_at',
            'source' => [
                'endpoint' => '/api/admin/analytics',
                'query' => ['include' => 'new_bookings_comparison'],
                'value_path' => 'new_bookings_comparison.current.value',
            ],
            'drill_down' => ['path' => '/bookings', 'filters_path' => 'new_bookings_comparison.current.filters'],
        ],
        'pending_providers' => [
            'label' => 'Pending provider approvals',
            'category' => 'operations',
            'definition' => 'Count of provider profiles awaiting approval.',
            'unit' => 'providers',
            'scope' => 'snapshot',
            'date_basis' => null,
            'source' => ['endpoint' => '/api/admin/dashboard', 'value_path' => 'metrics.pending_providers'],
            'drill_down' => ['path' => '/work-queue', 'query' => ['type' => 'pending_providers']],
        ],
        'bookings_total' => [
            'label' => 'Lifetime bookings',
            'category' => 'bookings',
            'definition' => 'Count of all stored bookings, regardless of creation date or status.',
            'unit' => 'bookings',
            'scope' => 'lifetime',
            'date_basis' => null,
            'source' => ['endpoint' => '/api/admin/dashboard', 'value_path' => 'metrics.bookings'],
            'drill_down' => ['path' => '/bookings'],
        ],
        'spaces_total' => [
            'label' => 'Spaces in the catalog',
            'category' => 'marketplace',
            'definition' => 'Count of non-deleted catalog spaces, regardless of publication status.',
            'unit' => 'spaces',
            'scope' => 'snapshot',
            'date_basis' => null,
            'source' => ['endpoint' => '/api/admin/dashboard', 'value_path' => 'metrics.spaces'],
            'drill_down' => ['path' => '/spaces'],
        ],
        'services_total' => [
            'label' => 'Services in the catalog',
            'category' => 'marketplace',
            'definition' => 'Count of non-deleted catalog services, regardless of publication status.',
            'unit' => 'services',
            'scope' => 'snapshot',
            'date_basis' => null,
            'source' => ['endpoint' => '/api/admin/dashboard', 'value_path' => 'metrics.services'],
            'drill_down' => ['path' => '/services'],
        ],
        self::AI_SESSIONS => [
            'label' => 'AI sessions',
            'category' => 'ai',
            'definition' => 'Count of AI sessions created during the reporting period, regardless of outcome.',
            'unit' => 'sessions',
            'scope' => 'period',
            'date_basis' => 'created_at',
            'source' => ['endpoint' => '/api/admin/ai/operations', 'value_path' => 'sessions.count'],
            'drill_down' => null,
            'report_path' => '/ai-operations',
        ],
        'pending_bookings' => [
            'label' => 'Pending bookings',
            'category' => 'bookings',
            'definition' => 'Count of bookings currently pending, including those without a scheduled start.',
            'unit' => 'bookings',
            'scope' => 'snapshot',
            'date_basis' => null,
            'source' => [...self::BOOKING_PERFORMANCE_SOURCE, 'value_path' => 'booking_performance.pending_bookings.value'],
            'drill_down' => ['path' => '/bookings', 'filters_path' => 'booking_performance.pending_bookings.filters'],
        ],
        'upcoming_pending_bookings' => [
            'label' => 'Upcoming pending bookings',
            'category' => 'bookings',
            'definition' => 'Count of pending bookings scheduled to start from the snapshot time through 24 hours later, inclusive.',
            'unit' => 'bookings',
            'scope' => 'snapshot',
            'date_basis' => 'starts_at',
            'source' => [...self::BOOKING_PERFORMANCE_SOURCE, 'value_path' => 'booking_performance.upcoming_pending_bookings.value'],
            'drill_down' => ['path' => '/bookings', 'filters_path' => 'booking_performance.upcoming_pending_bookings.filters'],
        ],
        'past_start_pending_bookings' => [
            'label' => 'Past-start pending bookings',
            'category' => 'bookings',
            'definition' => 'Count of pending bookings whose scheduled start is before the snapshot time.',
            'unit' => 'bookings',
            'scope' => 'snapshot',
            'date_basis' => 'starts_at',
            'source' => [...self::BOOKING_PERFORMANCE_SOURCE, 'value_path' => 'booking_performance.past_start_pending_bookings.value'],
            'drill_down' => ['path' => '/bookings', 'filters_path' => 'booking_performance.past_start_pending_bookings.filters'],
        ],
    ];

    public function all(): array
    {
        return array_map($this->definition(...), array_keys(self::DEFINITIONS + self::MARKETPLACE_DEFINITIONS + self::AI_DEFINITIONS));
    }

    private const TREND_CHARTS = [
        self::NEW_BOOKINGS => 'new_bookings_trend',
        'new_customer_accounts' => 'customer_growth_trend',
        'new_provider_profiles' => 'provider_growth_trend',
        self::AI_SESSIONS => 'ai_sessions_trend',
        'new_ai_users' => 'ai_user_adoption_trend',
    ];

    private const FEATURED_KPIS = [
        self::NEW_BOOKINGS,
        'new_customer_accounts',
        'new_provider_profiles',
        self::AI_SESSIONS,
        'new_ai_users',
    ];

    public function definition(string $id): array
    {
        return $this->baseDefinition($id) + [
            'trend_chart_id' => self::TREND_CHARTS[$id] ?? null,
            'featured_eligible' => in_array($id, self::FEATURED_KPIS, true),
        ];
    }

    private function baseDefinition(string $id): array
    {
        if (isset(self::DEFINITIONS[$id])) {
            return ['id' => $id, ...self::DEFINITIONS[$id]];
        }

        if (isset(self::AI_DEFINITIONS[$id])) {
            [$label, $definition, $unit, $dateBasis] = self::AI_DEFINITIONS[$id];

            return [
                'id' => $id,
                'label' => $label,
                'category' => 'ai',
                'definition' => $definition,
                'unit' => $unit,
                'scope' => 'period',
                'date_basis' => $dateBasis,
                'source' => [...self::AI_PERFORMANCE_SOURCE, 'value_path' => "ai_performance.metrics.{$id}.current.value"],
                'drill_down' => null,
                'report_path' => '/ai-operations',
            ];
        }

        [$label, $definition, $unit, $scope, $dateBasis, $path] = self::MARKETPLACE_DEFINITIONS[$id];
        $data = $scope === 'period' ? "period.{$id}.current" : "snapshot.{$id}";

        return [
            'id' => $id,
            'label' => $label,
            'category' => 'marketplace',
            'definition' => $definition,
            'unit' => $unit,
            'scope' => $scope,
            'date_basis' => $dateBasis,
            'source' => ['endpoint' => self::MARKETPLACE_ENDPOINT, 'value_path' => $data.'.value'],
            'drill_down' => ['path' => $path, 'filters_path' => $data.'.filters'],
        ];
    }
}
