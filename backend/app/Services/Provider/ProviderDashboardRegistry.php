<?php

namespace App\Services\Provider;

final class ProviderDashboardRegistry
{
    public const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'rejected'];

    public function kpis(): array
    {
        return [
            'bookings_created' => $this->definition('Bookings created', 'Owned bookings created in the period.', 'count', true, '/bookings'),
            'pending_bookings' => $this->definition('Pending bookings', 'Owned bookings currently pending.', 'count', false, '/bookings?status=pending'),
            'qualifying_bookings' => $this->definition('Qualifying bookings', 'Confirmed or completed JOD bookings with confirmation in the period.', 'count', true, '/finance/export'),
            'booking_value' => $this->definition('Booking value', 'Total booking value of qualifying bookings.', 'JOD', true, '/finance/export'),
            'published_reviews' => $this->definition('Published reviews', 'Published reviews created in the period with ratings from 1 to 5.', 'count', true, '/reviews'),
            'average_rating' => $this->definition('Average rating', 'Average rating across the published reviews in the period.', 'rating', true, '/reviews'),
            'unread_threads' => $this->definition('Unread customer threads', 'Owned bookings with at least one unread customer message.', 'count', false),
            'upcoming_bookings' => $this->definition('Upcoming confirmed bookings', 'Owned confirmed bookings with a future start time.', 'count', false),
        ];
    }

    public function charts(): array
    {
        return [
            'bookings_created_trend' => $this->definition('Bookings created over time', 'Weekly counts by booking creation date.', 'count', true, '/bookings'),
            'booking_value_trend' => $this->definition('Booking value over time', 'Weekly JOD booking value by confirmation date.', 'JOD', true, '/finance/export'),
            'booking_status' => $this->definition('Booking status', 'Current status of owned bookings created in the period.', 'count', false, '/bookings', true),
            'rating_distribution' => $this->definition('Rating distribution', 'Published reviews grouped by rating and filtered by creation date.', 'count', true, '/reviews'),
        ];
    }

    public function defaults(): array
    {
        return [
            'kpi_ids' => ['bookings_created', 'pending_bookings', 'booking_value', 'published_reviews', 'unread_threads'],
            'chart_ids' => ['bookings_created_trend', 'booking_value_trend'],
        ];
    }

    private function definition(string $label, string $description, string $unit, bool $comparison, ?string $destination = null, ?bool $period = null): array
    {
        return [
            'label' => $label,
            'definition' => $description,
            'unit' => $unit,
            'supports_comparison' => $comparison,
            'filters' => ($period ?? $comparison) ? ['from', 'until'] : [],
            'destination' => $destination === null ? null : '/api/provider'.$destination,
        ];
    }
}
