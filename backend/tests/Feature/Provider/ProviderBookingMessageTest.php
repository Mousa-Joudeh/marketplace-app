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

    public function test_booking_write_limits_are_scoped_to_the_provider_account(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        [$other] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $booking = ProviderAvailabilityTest::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $base = '/api/provider/bookings/'.$booking->id;
        $this->actingAs($owner, 'web');

        foreach (['messages' => 30, 'deliveries' => 10] as $kind => $limit) {
            for ($attempt = 0; $attempt < $limit; $attempt++) {
                $this->postJson($base.'/'.$kind)->assertUnprocessable();
            }
            $this->postJson($base.'/'.$kind)->assertTooManyRequests();
        }

        Auth::forgetGuards();
        $this->actingAs($other, 'web')->postJson($base.'/messages')->assertUnprocessable();
    }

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
        $invalid = $booking->messages()->forceCreate([
            'sender_id' => $foreign->id, 'client_message_id' => (string) Str::uuid(), 'body' => 'Unrelated sender',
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
        $invalid->update(['attachment_storage_key' => $booking->messages()->findOrFail($data['id'])->attachment_storage_key]);
        $this->getJson($uri.'/'.$invalid->id.'/attachment')->assertNotFound();
        $this->postJson($uri, [
            'client_message_id' => (string) Str::uuid(), 'body' => 'Reply', 'reply_to_message_id' => $invalid->id,
        ])->assertNotFound();
        $send($pdf)->assertOk()->assertJsonPath('data.id', $data['id']);
        $send($pdf.' altered')->assertConflict();
        $this->assertCount(1, Storage::disk('local')->allFiles('provider-bookings'));
        $this->assertSame($pdf, $this->get($data['attachment']['download_path'])->assertDownload('brief.pdf')->streamedContent());
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'provider.booking_message.attachment_accessed', 'subject_id' => $data['id'],
        ]);
        $this->patchJson($uri.'/'.$data['id'].'/read')->assertConflict();
        $this->getJson($uri.'?per_page=1')->assertOk()->assertJsonPath('meta.total', 2);
        $booking->forceFill(['status' => 'completed'])->saveOrFail();
        $send($pdf)->assertOk()->assertJsonPath('data.id', $data['id']);
        $this->postJson($uri, ['client_message_id' => (string) Str::uuid(), 'body' => 'New message'])->assertConflict();
        $this->assertCount(1, Storage::disk('local')->allFiles('provider-bookings'));
        Auth::forgetGuards();
        $this->actingAs($foreign, 'web')->getJson($data['attachment']['download_path'])->assertNotFound();
    }
}
