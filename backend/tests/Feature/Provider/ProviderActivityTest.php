<?php

namespace Tests\Feature\Provider;

use App\Models\MarketplaceActivityEvent;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ProviderActivityTest extends TestCase
{
    use DatabaseTransactions;

    public function test_queue_and_alerts_rank_owned_candidates_and_use_actual_message_read_state(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 5)->setTime(10, 0));
        [$owner, $profile] = ProviderCatalogTest::provider();
        [, $foreign] = ProviderCatalogTest::provider();
        $pending = ProviderReviewTest::booking($profile, ['status' => 'pending']);
        $due = ProviderReviewTest::booking($profile, ['status' => 'confirmed', 'delivery_due_at' => now()->addDay()]);
        $overdue = ProviderReviewTest::booking($profile, ['status' => 'confirmed', 'delivery_due_at' => now()->subDay()]);
        $delivered = ProviderReviewTest::booking($profile, ['status' => 'confirmed', 'delivery_due_at' => now()->subDays(2)]);
        $delivered->deliveries()->forceCreate([
            'title' => 'Final', 'delivery_type' => 'final', 'source_type' => 'external_link',
            'file_reference' => 'https://example.test/result', 'delivered_at' => now(), 'delivered_by_user_id' => $owner->id,
        ]);
        ProviderReviewTest::booking($foreign, ['status' => 'pending']);
        $thread = ProviderReviewTest::booking($profile);
        $thread->messages()->forceCreate(['sender_id' => $thread->customer_id, 'body' => 'Private message', 'client_message_id' => (string) Str::uuid()]);
        $thread->messages()->forceCreate(['sender_id' => $thread->customer_id, 'body' => 'Second message', 'client_message_id' => (string) Str::uuid()]);
        $delivered->messages()->forceCreate(['sender_id' => $owner->id, 'body' => 'Outbound message', 'client_message_id' => (string) Str::uuid()]);
        $review = ProviderReviewTest::review($profile);

        $queue = $this->actingAs($owner, 'web')->getJson('/api/provider/dashboard/operational-queue')->assertOk()->json('data');
        $this->assertSame(['delivery_overdue', 'delivery_due', 'pending_booking', 'unread_thread', 'unanswered_review'], array_column($queue, 'type'));
        $this->assertSame(array_map('strval', [$overdue->id, $due->id, $pending->id, $thread->id, $review->id]), array_column($queue, 'subject_id'));
        $this->getJson('/api/provider/alerts?type=unread_thread')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.destination', '/api/provider/bookings/'.$thread->id.'/messages');
        $this->getJson('/api/provider/alerts?type=unknown')->assertUnprocessable();
    }

    public function test_activity_paging_excludes_foreign_subjects_and_private_events(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        [, $foreign] = ProviderCatalogTest::provider();
        $booking = ProviderReviewTest::booking($profile);
        $foreignBooking = ProviderReviewTest::booking($foreign);
        $write = fn (string $event, int $id) => (new MarketplaceActivityEvent)->forceFill([
            'event_type' => $event, 'actor_id' => $owner->id, 'subject_type' => 'bookings',
            'subject_id' => $id, 'occurred_at' => '2026-12-05 10:00:00.123456',
            'metadata' => ['private' => 'excluded'],
        ])->saveOrFail();
        $write('provider.booking.accepted', $booking->id);
        $write('provider.booking.rejected', $booking->id);
        $write('provider.booking.rejected', $foreignBooking->id);
        $write('provider.booking_delivery.file_accessed', $booking->id);

        $path = '/api/provider/activity?per_page=1';
        $page = $this->actingAs($owner, 'web')->getJson($path)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.type', 'provider.booking.rejected')->assertJsonMissingPath('data.0.metadata');
        $this->getJson($path.'&cursor='.urlencode($page->json('next_cursor')))->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.type', 'provider.booking.accepted')->assertJsonPath('next_cursor', null);
        $this->getJson($path.'&cursor=e30')->assertUnprocessable();
    }
}
