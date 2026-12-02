<?php

namespace App\Services\Admin;

use App\Models\MarketplaceActivityEvent;
use Illuminate\Support\Facades\Log;
use Throwable;

final class DeterministicAdminInsights
{
    private const RULES = [
        'past_start_pending_bookings' => ['operations', 'high', 'positive', 'Past-start pending bookings', 'Review the affected bookings and follow up with providers.'],
        'upcoming_pending_bookings' => ['operations', 'medium', 'positive', 'Upcoming pending bookings', 'Review bookings starting within 24 hours and follow up with providers.'],
        'pending_providers' => ['operations', 'normal', 'positive', 'Pending provider approvals', 'Review the approval queue and verify eligibility before deciding.'],
        'new_bookings' => ['marketplace', 'normal', 'change', 'Change in new bookings', 'Review booking creation for both reporting periods.'],
        'booking_customers' => ['marketplace', 'normal', 'change', 'Change in booking customers', 'Review the distinct participating customers.'],
        'providers_receiving_bookings' => ['marketplace', 'normal', 'change', 'Change in provider participation', 'Review the distinct providers receiving bookings.'],
        'eligible_published_spaces' => ['supply', 'normal', 'positive', 'Eligible published spaces', 'Review published spaces matching current eligibility.'],
        'eligible_published_services' => ['supply', 'normal', 'positive', 'Eligible published services', 'Review published services matching current eligibility.'],
        'eligible_published_packages' => ['supply', 'normal', 'positive', 'Eligible published packages', 'Review published packages matching current eligibility.'],
        'providers_without_published_listings' => ['supply', 'normal', 'positive', 'Providers without published listings', 'Review approved active providers without a published listing.'],
        'ai_sessions' => ['ai', 'normal', 'positive', 'Recorded AI sessions', 'Review usage in AI Operations.'],
        'unique_ai_users' => ['ai', 'normal', 'positive', 'Distinct recorded AI users', 'Review adoption in AI Operations.'],
        'new_ai_subscriptions' => ['ai', 'normal', 'positive', 'AI subscription periods started', 'Review recorded subscription periods in AI Operations.'],
        'recorded_admin_actions' => ['activity', 'normal', 'positive', 'Recorded administrative actions', 'Review the captured audit records for this period.'],
    ];

    public function __construct(private BatchAnalyticsReport $analytics, private MarketplaceActivityQuery $activity) {}

    public function build(array $filters): array
    {
        $period = new ReportingPeriod($filters);
        $batch = $this->analytics->build([
            'kpi_ids' => array_diff(array_keys(self::RULES), ['recorded_admin_actions']),
        ], $period);
        $evidence = (array) $batch['kpis'];
        $evidence['recorded_admin_actions'] = $this->activityEvidence($period);
        $findings = [];
        foreach (self::RULES as $id => [$category, $priority, $condition, $title, $followUp]) {
            $reading = $evidence[$id];
            $change = $reading['comparison']['absolute_change'] ?? null;
            if ($reading['state'] !== 'available' || ($condition === 'change' ? $change === null || $change == 0 : $reading['value'] <= 0)) {
                continue;
            }
            $findings[] = [
                'id' => $id,
                'category' => $category,
                'priority' => $priority,
                'title' => $title,
                'evidence_id' => $id,
                'recommended_follow_up' => $followUp,
                'destination' => $reading['drill_down'],
            ];
        }

        $available = array_filter($evidence, fn (array $reading): bool => $reading['state'] === 'available');
        $incomplete = count($available) !== count($evidence)
            || array_filter($available, fn (array $reading): bool => isset($reading['comparison']) && $reading['comparison']['state'] !== 'available') !== [];

        return [
            'as_of' => $batch['as_of'],
            'period' => $batch['period'],
            'state' => $available === [] ? 'unavailable' : ($incomplete ? 'partial' : 'available'),
            'evidence' => $evidence,
            'findings' => $findings,
            'limitations' => [
                'Snapshot counts reflect current records; as_of fixes time boundaries.',
                'Participation uses retained accounts and profiles. Listing counts describe publication eligibility, not capacity.',
                'AI sessions and subscription-period starts do not measure successful execution or payment.',
                'Administrative activity includes captured events only; historical coverage is unavailable.',
            ],
        ];
    }

    private function activityEvidence(ReportingPeriod $period): array
    {
        try {
            $value = $this->activity->auditCount($period->currentWindow());
            $state = 'available';
        } catch (Throwable $error) {
            Log::warning('Admin intelligence activity count failed.', ['exception_type' => $error::class]);
            $value = null;
            $state = 'error';
        }

        return [
            'state' => $state,
            'value' => $value,
            'scope' => 'period',
            'comparison' => null,
            'coverage' => MarketplaceActivityEvent::COVERAGE,
            'drill_down' => null,
        ];
    }
}
