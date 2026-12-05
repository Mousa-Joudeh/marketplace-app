<?php

namespace Tests\Feature\Provider;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ProviderBookingMessageTest extends TestCase
{
    use DatabaseTransactions;

    public function test_thread_read_state_and_retry_with_private_attachment(): void
    {
        Storage::fake('local');
        [$owner, $profile] = ProviderCatalogTest::provider();
        [$foreign] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $booking = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $other = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $incoming = $booking->messages()->forceCreate([
            'sender_id' => $booking->customer_id, 'client_message_id' => (string) Str::uuid(), 'body' => 'Hello',
        ]);
        $uri = '/api/provider/bookings/'.$booking->id.'/messages';
        $this->actingAs($owner, 'web');
        $readUri = $uri.'/'.$incoming->id.'/read';
        $readAt = $this->patchJson($readUri)->assertOk()->json('data.read_at');
        $this->assertNotNull($readAt);
        $this->patchJson($readUri)->assertOk()->assertJsonPath('data.read_at', $readAt);
        $this->patchJson('/api/provider/bookings/'.$other->id.'/messages/'.$incoming->id.'/read')->assertNotFound();

        $pdf = "%PDF-1.4\nSynthetic document";
        $input = ['client_message_id' => (string) Str::uuid(), 'reply_to_message_id' => $incoming->id];
        $send = fn (string $content) => $this->post($uri, $input + [
            'attachment' => UploadedFile::fake()->createWithContent('brief.pdf', $content),
        ], ['Accept' => 'application/json']);
        $data = $send($pdf)->assertCreated()->assertJsonMissingPath('data.attachment_storage_key')->json('data');
        $send($pdf)->assertOk()->assertJsonPath('data.id', $data['id']);
        $send($pdf.' altered')->assertConflict();
        $this->assertCount(1, Storage::disk('local')->allFiles('provider-bookings'));
        $this->assertSame($pdf, $this->get($data['attachment']['download_path'])->assertDownload('brief.pdf')->streamedContent());
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'provider.booking_message.attachment_accessed', 'subject_id' => $data['id'],
        ]);
        $this->patchJson($uri.'/'.$data['id'].'/read')->assertConflict();
        $this->getJson($uri.'?per_page=1')->assertOk()->assertJsonPath('meta.total', 2);
        Auth::forgetGuards();
        $this->actingAs($foreign, 'web')->getJson($data['attachment']['download_path'])->assertNotFound();
    }
}
