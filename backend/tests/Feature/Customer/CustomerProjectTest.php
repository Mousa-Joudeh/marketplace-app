<?php

namespace Tests\Feature\Customer;

use App\Models\MarketplaceActivityEvent;
use App\Models\ProjectAsset;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class CustomerProjectTest extends TestCase
{
    use DatabaseTransactions;

    public function test_project_briefs_copy_without_bookings_and_associations_require_same_customer(): void
    {
        [$customer, , $booking] = CustomerBookingAccessTest::reservation();
        [$other, , $foreign] = CustomerBookingAccessTest::reservation();
        $this->actingAs($customer, 'web');
        $base = '/api/customer/projects';
        $fields = [
            'title' => 'Production 100% plan', 'brief' => 'Capture the final production.',
            'budget' => '450.125', 'target_channels' => ['Website'], 'planned_deliverables' => ['Final photographs'],
        ];
        $this->getJson($base.'/templates')->assertOk()->assertJsonPath('data.0.id', 'production-brief-v1');
        $this->postJson($base, ['title' => 'From template', 'template' => 'production-brief-v1'])->assertCreated()
            ->assertJsonPath('data.brief', "Project goal\n\nCreative direction\n\nDeliverables and deadlines");
        $this->postJson($base, $fields + ['customer_id' => $other->id])->assertUnprocessable();
        $id = $this->postJson($base, $fields)->assertCreated()
            ->assertJsonPath('data.budget', '450.125')->assertJsonPath('data.status', 'draft')->json('data.id');
        $url = $base.'/'.$id;
        $this->getJson($base.'?search=100%25')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonMissingPath('data.0.brief');
        $this->getJson($url)->assertOk()->assertJsonPath('data.brief', $fields['brief']);
        $plan = ['revision' => 0, 'requirements' => [], 'milestones' => []];
        $this->patchJson($url.'/planning', $plan)->assertOk()->assertJsonPath('data.planning_revision', 1);
        $this->patchJson($url.'/planning', $plan)->assertConflict();
        $this->putJson($url.'/bookings/'.$foreign->id)->assertNotFound();
        $this->putJson($url.'/bookings/'.$booking->id)->assertNoContent();
        $this->putJson($url.'/bookings/'.$booking->id)->assertNoContent();
        $this->getJson('/api/customer/bookings?project_id='.$id)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.project_id', $id);
        $this->deleteJson($url)->assertConflict();

        $duplicate = $this->postJson($url.'/duplicate', ['title' => 'Second production'])->assertCreated()
            ->assertJsonPath('data.brief', $fields['brief'])->json('data.id');
        $this->getJson('/api/customer/bookings?project_id='.$duplicate)->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson($base.'/'.$duplicate)->assertNoContent();
        $this->deleteJson($url.'/bookings/'.$booking->id)->assertNoContent();
        $this->assertNull($booking->fresh()->project_id);
        $this->patchJson($url, ['status' => 'archived'])->assertOk()->assertJsonPath('data.status', 'archived');
        $this->patchJson($url, ['brief' => 'Attempt to change archive'])->assertConflict();

        Auth::forgetGuards();
        $this->actingAs($other, 'web')->getJson($url)->assertNotFound();
        $this->patchJson($url, ['title' => 'Foreign change'])->assertNotFound();
        $this->postJson($url.'/duplicate')->assertNotFound();
    }

    public function test_private_assets_are_owned_downloads_are_audited_and_archives_are_read_only(): void
    {
        Storage::fake('local');
        $customer = User::factory()->create(['status' => 'active']);
        $other = User::factory()->create(['status' => 'active']);
        $project = $customer->projects()->create(['title' => 'Asset project', 'brief' => 'Synthetic']);
        $otherProject = $other->projects()->create(['title' => 'Other project', 'brief' => 'Synthetic']);
        $base = '/api/customer/projects/';
        $url = $base.$project->id.'/assets';
        $png = static fn () => UploadedFile::fake()->createWithContent('fixture.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD14AAAAASUVORK5CYII=',
        ));

        $this->actingAs($customer, 'web')->post($url, ['file' => $png(), 'display_name' => 'Storyboard'], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonMissingPath('data.storage_key');
        $file = $project->assets()->firstOrFail();
        Storage::disk('local')->assertExists($file->storage_key);
        $download = $url.'/'.$file->id.'/file';
        $this->getJson($download)->assertOk()->assertDownload('fixture.png');
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'customer.project_asset.downloaded', 'subject_id' => $file->id, 'actor_id' => $customer->id,
        ]);
        $this->getJson($url)->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.storage_key');
        $this->getJson($base.$otherProject->id.'/assets/'.$file->id.'/file')->assertNotFound();
        Auth::forgetGuards();
        $this->actingAs($other, 'web')->getJson($download)->assertNotFound();
        $this->deleteJson($url.'/'.$file->id)->assertNotFound();
        $this->assertSame(1, MarketplaceActivityEvent::where('event_type', 'customer.project_asset.downloaded')->count());

        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->deleteJson($url.'/'.$file->id)->assertNoContent();
        $this->getJson($download)->assertNotFound();
        $this->assertSoftDeleted($file);
        $this->assertNotNull(ProjectAsset::withTrashed()->find($file->id));
        $project->forceFill(['status' => 'archived'])->saveOrFail();
        $this->post($url, ['file' => $png()], ['Accept' => 'application/json'])->assertConflict();
    }
}
