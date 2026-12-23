<?php

namespace Tests\Feature\Provider;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Customer\CustomerBookingAccessTest;
use Tests\TestCase;

final class ProviderBookingDeliveryTest extends TestCase
{
    use DatabaseTransactions;

    public function test_deliveries_are_private_immutable_versions_with_scoped_items(): void
    {
        Storage::fake('local');
        [$owner, $profile] = ProviderCatalogTest::provider();
        [$foreign] = ProviderCatalogTest::provider();
        $space = ProviderCatalogTest::space($profile, ProviderCatalogTest::category());
        $booking = ProviderAvailabilityTest::booking($profile, 'confirmed', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $pending = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
        $uri = '/api/provider/bookings/'.$booking->id.'/deliveries';
        $link = ['title' => 'Preview', 'delivery_type' => 'draft', 'external_url' => 'https://example.test/preview'];
        $this->actingAs($owner, 'web')->postJson('/api/provider/bookings/'.$pending->id.'/deliveries', $link)->assertConflict();
        $this->postJson($uri, array_replace($link, ['external_url' => 'http://example.test/preview']))->assertUnprocessable();
        $this->postJson($uri, $link + ['booking_item_id' => $pending->items()->firstOrFail()->id])->assertNotFound();
        $draft = $this->postJson($uri, $link + ['booking_item_id' => $booking->items()->firstOrFail()->id])->assertCreated()->json('data');
        $this->postJson($uri, $link + ['booking_item_id' => $draft['booking_item_id']])->assertConflict();
        $upload = fn () => $this->post($uri, [
            'title' => 'Final', 'delivery_type' => 'final', 'previous_delivery_id' => $draft['id'],
            'file' => UploadedFile::fake()->createWithContent('result.pdf', "%PDF-1.4\nSynthetic result"),
        ], ['Accept' => 'application/json']);
        $final = $upload()->assertCreated()->assertJsonMissingPath('data.file_reference')->json('data');
        $this->assertSame($draft['booking_item_id'], $final['booking_item_id']);
        $upload()->assertConflict();
        $this->assertCount(1, Storage::disk('local')->allFiles('provider-bookings'));
        $this->postJson($uri, $link + ['previous_delivery_id' => $final['id']])->assertConflict();
        $this->getJson($uri.'/'.$draft['id'])->assertOk()->assertJsonPath('data.external_url', $link['external_url']);
        $this->getJson($uri.'/'.$draft['id'].'/file')->assertNotFound();
        $this->get($final['file']['download_path'])->assertDownload('result.pdf');
        $this->getJson($uri)->assertOk()->assertJsonPath('meta.total', 2);
        Auth::forgetGuards();
        $this->actingAs($foreign, 'web')->getJson($final['file']['download_path'])->assertNotFound();
    }

    public function test_pending_cancellation_blocks_delivery_until_admin_rejects_the_request(): void
    {
        $disk = Storage::fake('local');
        [$customer, $provider, $booking] = CustomerBookingAccessTest::reservation();
        $booking->forceFill(['starts_at' => now()->addDay()])->saveOrFail();
        $uri = '/api/provider/bookings/'.$booking->id.'/deliveries';
        $submit = fn () => $this->post($uri, [
            'title' => 'Final', 'delivery_type' => 'final',
            'file' => UploadedFile::fake()->createWithContent('final.pdf', "%PDF-1.4\nSynthetic result"),
        ], ['Accept' => 'application/json']);

        $requestId = $this->actingAs($customer, 'web')->postJson('/api/customer/bookings/'.$booking->id.'/cancellation-request')
            ->assertOk()->json('data.cancellation_request.id');
        Auth::forgetGuards();
        $this->actingAs($provider, 'web');
        $submit()->assertConflict();
        $this->assertSame([], $disk->allFiles());
        $this->assertSame(0, $booking->deliveries()->count());

        Auth::forgetGuards();
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin, 'web')->postJson('/api/admin/bookings/'.$booking->id.'/cancellation', [
            'decision' => 'reject', 'reason' => 'Synthetic decision', 'request_id' => $requestId,
        ])->assertOk();
        Auth::forgetGuards();
        $this->actingAs($provider, 'web');
        $submit()->assertCreated();
    }
}
