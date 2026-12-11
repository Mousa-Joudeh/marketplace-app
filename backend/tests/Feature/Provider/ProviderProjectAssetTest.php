<?php

namespace Tests\Feature\Provider;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Feature\Customer\CustomerBookingAccessTest;
use Tests\TestCase;

final class ProviderProjectAssetTest extends TestCase
{
    use DatabaseTransactions;

    public function test_single_booking_grant_and_revocation_control_provider_file_access(): void
    {
        Storage::fake('local');
        [$customer, $provider, $booking] = CustomerBookingAccessTest::reservation();
        [, $other] = CustomerBookingAccessTest::reservation();
        $project = $customer->projects()->create(['title' => 'Fixture', 'brief' => 'Fixture']);
        $booking->forceFill(['project_id' => $project->id])->saveOrFail();
        $key = 'customer-projects/'.$project->id.'/'.strtolower((string) Str::ulid()).'.pdf';
        Storage::disk('local')->put($key, 'fixture');
        $asset = $project->assets()->create(['original_name' => 'fixture.pdf', 'asset_type' => 'document', 'storage_key' => $key]);
        $url = '/api/provider/bookings/'.$booking->id.'/project-assets/'.$asset->id.'/file';
        $grant = '/api/customer/projects/'.$project->id.'/assets/'.$asset->id.'/share/'.$booking->id;
        $this->actingAs($provider, 'web')->getJson($url)->assertNotFound();
        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->putJson($grant)->assertNoContent();
        Auth::forgetGuards();
        $this->actingAs($other, 'web')->getJson($url)->assertNotFound();
        Auth::forgetGuards();
        $this->actingAs($provider, 'web')->getJson($url)->assertOk()->assertDownload('fixture.pdf');
        Auth::forgetGuards();
        $this->actingAs($customer, 'web')->deleteJson($grant)->assertNoContent();
        Auth::forgetGuards();
        $this->actingAs($provider, 'web')->getJson($url)->assertNotFound();
    }
}
