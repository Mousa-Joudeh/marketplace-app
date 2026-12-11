<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerBookingMessageTest extends TestCase
{
    use DatabaseTransactions;

    public function test_participants_can_page_reply_and_acknowledge_received_messages(): void
    {
        [$customer, $provider, $booking] = CustomerBookingAccessTest::reservation();
        [, $foreignProvider, $foreign] = CustomerBookingAccessTest::reservation();
        $incoming = $booking->messages()->forceCreate([
            'sender_id' => $provider->id, 'body' => 'Synthetic incoming', 'client_message_id' => (string) Str::uuid(),
        ]);
        $otherMessage = $foreign->messages()->forceCreate([
            'sender_id' => $foreignProvider->id, 'body' => 'Other thread', 'client_message_id' => (string) Str::uuid(),
        ]);
        $booking->messages()->forceCreate([
            'sender_id' => $foreignProvider->id, 'body' => 'Invalid legacy sender', 'client_message_id' => (string) Str::uuid(),
        ]);
        $url = '/api/customer/bookings/'.$booking->id.'/messages';
        $this->actingAs($customer, 'web')->getJson($url)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.direction', 'incoming')->assertJsonMissingPath('data.0.sender_id');
        $this->patchJson($url.'/'.$incoming->id.'/read')->assertOk()->assertJsonPath('data.direction', 'incoming');
        $this->assertNotNull($incoming->fresh()->read_at);

        $reply = ['client_message_id' => (string) Str::uuid(), 'body' => 'Confirmed'];
        $this->postJson($url, $reply + ['reply_to_message_id' => $otherMessage->id])->assertNotFound();
        $reply += ['reply_to_message_id' => $incoming->id];
        $id = $this->postJson($url, $reply)->assertCreated()->assertJsonPath('data.direction', 'outgoing')->json('data.id');
        $this->postJson($url, $reply)->assertOk()->assertJsonPath('data.id', $id);
        $this->postJson($url, array_replace($reply, ['body' => 'Changed']))->assertConflict();
        $this->patchJson($url.'/'.$id.'/read')->assertConflict();
        $this->assertSame(1, $booking->messages()->where('sender_id', $customer->id)->count());

        $booking->forceFill(['status' => 'completed'])->saveOrFail();
        $this->postJson($url, $reply)->assertOk()->assertJsonPath('data.id', $id);
        $this->postJson($url, array_replace($reply, ['client_message_id' => (string) Str::uuid()]))->assertConflict();
        $this->getJson('/api/customer/bookings/'.$foreign->id.'/messages')->assertNotFound();
    }

    public function test_attachments_are_private_and_retry_cleanup_does_not_remove_the_original(): void
    {
        Storage::fake('local');
        [$customer, , $booking] = CustomerBookingAccessTest::reservation('pending');
        $url = '/api/customer/bookings/'.$booking->id.'/messages';
        $clientId = (string) Str::uuid();
        $png = static fn () => UploadedFile::fake()->createWithContent('approved.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD14AAAAASUVORK5CYII=',
        ));

        $this->actingAs($customer, 'web');
        $id = $this->post($url, ['client_message_id' => $clientId, 'attachment' => $png()], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonMissingPath('data.attachment_storage_key')->json('data.id');
        $this->post($url, ['client_message_id' => $clientId, 'attachment' => $png()], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.id', $id);
        $this->assertCount(1, Storage::disk('local')->allFiles('provider-bookings'));
        $this->getJson($url.'/'.$id.'/attachment')->assertOk()->assertDownload('approved.png');
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'customer.booking_message.attachment_accessed', 'subject_id' => $id,
        ]);

        Auth::forgetGuards();
        $this->actingAs(User::factory()->create(['status' => 'active']), 'web')
            ->getJson($url.'/'.$id.'/attachment')->assertNotFound();
    }
}
