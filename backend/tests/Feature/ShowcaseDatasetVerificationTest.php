<?php

namespace Tests\Feature;

use Database\Seeders\ShowcaseAnalyticsSeeder;
use Database\Seeders\ShowcaseBookingsSeeder;
use Database\Seeders\ShowcaseWorkspaceSeeder;
use PHPUnit\Framework\TestCase;
use Tests\TestCase as VerifiedDatabaseTestCase;

final class ShowcaseDatasetVerificationTest extends TestCase
{
    public function test_reconciliation_uses_integer_jod_fils(): void
    {
        self::assertSame(18333, self::fils('18.333'));
        self::assertSame(0, self::fils('0.000'));
        self::assertSame(500000, self::fils('500.00'));
    }

    public function test_existing_isolated_showcase_snapshot_reconciles(): void
    {
        foreach (['CONCURRENCY_TEST_DB_DATABASE', 'CONCURRENCY_TEST_DB_PORT', 'CONCURRENCY_TEST_DB_SERVER_UUID'] as $key) {
            if (! getenv($key)) {
                self::markTestSkipped('Verified isolated MySQL runner identity is unavailable.');
            }
        }

        $harness = new class('test_read_only_showcase_snapshot') extends VerifiedDatabaseTestCase {};
        try {
            $connection = $harness->createApplication()['db']->connection();
        } finally {
            restore_error_handler();
            restore_exception_handler();
        }
        $scope = fn () => $connection->table('bookings')->where('reference', 'like', 'SC-BK-%');
        if (! $scope()->exists()) {
            self::markTestSkipped('The verified isolated database has no approved showcase snapshot.');
        }

        self::assertSame(ShowcaseBookingsSeeder::COUNT, $scope()->count());
        $bookingIds = fn () => $scope()->select('id');
        self::assertSame(ShowcaseBookingsSeeder::REVIEWS, $connection->table('reviews')->whereIn('booking_id', $bookingIds())->count());
        self::assertSame(ShowcaseWorkspaceSeeder::PROJECTS, $connection->table('projects')->where('title', 'like', '[Showcase %')->count());
        self::assertSame(ShowcaseAnalyticsSeeder::AI_SESSIONS, $connection->table('ai_sessions')->where('invocation_key', 'like', 'showcase-ai-%')->count());
        self::assertSame(ShowcaseAnalyticsSeeder::VISITS, $connection->table('page_visits')->where('analytics_session_id', 'like', 'sc-showcase-visit-%')->count());

        self::assertFalse($connection->table('bookings as booking')->join('projects as project', 'project.id', '=', 'booking.project_id')
            ->where('booking.reference', 'like', 'SC-BK-%')
            ->where(fn ($query) => $query->whereColumn('project.customer_id', '<>', 'booking.customer_id')
                ->orWhereColumn('project.created_at', '>', 'booking.created_at'))->exists());
        self::assertFalse($connection->table('reviews as review')->join('bookings as booking', 'booking.id', '=', 'review.booking_id')
            ->where('booking.reference', 'like', 'SC-BK-%')
            ->where(fn ($query) => $query->where('booking.status', '<>', 'completed')
                ->orWhereNull('booking.completed_at')->orWhereColumn('review.created_at', '<', 'booking.completed_at'))->exists());
        self::assertFalse($connection->table('project_assets as asset')->join('bookings as booking', 'booking.id', '=', 'asset.shared_booking_id')
            ->where('booking.reference', 'like', 'SC-BK-%')
            ->where(fn ($query) => $query->whereColumn('asset.project_id', '<>', 'booking.project_id')
                ->orWhereColumn('asset.shared_at', '<', 'booking.created_at'))->exists());

        $units = [];
        $scope()->orderBy('id')->chunkById(400, function ($bookings) use ($connection, &$units): void {
            $ids = $bookings->pluck('id');
            $lines = $connection->table('booking_items')->whereIn('booking_id', $ids)->get()->groupBy('booking_id');
            $payments = $connection->table('payments')->whereIn('booking_id', $ids)->get()->groupBy('booking_id');
            $owners = collect(['space_id' => 'spaces', 'service_id' => 'services', 'package_id' => 'packages', 'equipment_id' => 'equipment'])
                ->map(fn ($table, $key) => $connection->table($table)->whereIn('id', $lines->flatten(1)->pluck($key)->filter()->unique())
                    ->pluck('provider_profile_id', 'id'));

            foreach ($bookings as $booking) {
                $items = $lines->get($booking->id, collect());
                $primary = $items->where('item_role', 'primary');
                self::assertCount(1, $primary);
                $units[$primary->first()->pricing_unit_snapshot] = true;
                self::assertSame(self::fils($booking->subtotal_amount), $items->sum(fn ($item) => self::fils($item->line_total_amount)));
                self::assertSame(self::fils($booking->total_amount), self::fils($booking->subtotal_amount) - self::fils($booking->discount_amount));

                foreach ($items as $item) {
                    $references = $owners->filter(fn ($map, $key) => $item->{$key} !== null);
                    self::assertCount(1, $references);
                    $field = $references->keys()->first();
                    self::assertEquals($booking->provider_profile_id, $references[$field]->get($item->{$field}));
                    if ($item->parent_booking_item_id !== null) {
                        self::assertTrue($items->contains('id', $item->parent_booking_item_id));
                    }
                }

                $transactions = $payments->get($booking->id, collect());
                foreach ($transactions as $transaction) {
                    self::assertSame($booking->currency, $transaction->currency);
                    self::assertGreaterThanOrEqual($booking->created_at, $transaction->created_at);
                    if ($transaction->transaction_type === 'refund') {
                        $parent = $transactions->firstWhere('id', $transaction->parent_payment_id);
                        self::assertNotNull($parent);
                        self::assertSame('charge', $parent->transaction_type);
                        self::assertSame('paid', $parent->status);
                        self::assertLessThanOrEqual(self::fils($parent->amount), self::fils($transaction->amount));
                    }
                }
                if ($booking->status === 'completed') {
                    self::assertSame(self::fils($booking->total_amount), $transactions->where('status', 'paid')
                        ->where('transaction_type', 'charge')->sum(fn ($payment) => self::fils($payment->amount)));
                }
            }
        });
        self::assertEqualsCanonicalizing(['hourly', 'daily', 'fixed'], array_keys($units));
    }

    private static function fils(string $amount): int
    {
        [$whole, $fraction] = array_pad(explode('.', $amount, 2), 2, '');

        return (int) $whole * 1000 + (int) str_pad($fraction, 3, '0');
    }
}
