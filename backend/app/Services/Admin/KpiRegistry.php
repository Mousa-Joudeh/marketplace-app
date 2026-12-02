<?php

namespace App\Services\Admin;

class KpiRegistry
{
    public const NEW_BOOKINGS = 'new_bookings';

    public const AI_SESSIONS = 'ai_sessions';

    public const BOOKING_PERFORMANCE_SOURCE = [
        'endpoint' => '/api/admin/analytics',
        'query' => ['include' => BookingPerformanceQuery::INCLUDE],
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
        return array_map($this->definition(...), array_keys(self::DEFINITIONS));
    }

    public function definition(string $id): array
    {
        return ['id' => $id, ...self::DEFINITIONS[$id]];
    }
}
