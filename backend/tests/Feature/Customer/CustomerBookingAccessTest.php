<?php

namespace Tests\Feature\Customer;

use App\Models\User;
use App\Services\Provider\ProviderBookingFiles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerBookingAccessTest extends TestCase
{
    use DatabaseTransactions;

    public static function reservation(string $status = 'confirmed'): array
    {
        $customer = User::factory()->create(['status' => 'active']);
        $owner = User::factory()->create(['role' => 'provider', 'status' => 'active']);
        $profile = $owner->providerProfile()->forceCreate([
            'display_name' => 'M2 production provider', 'city' => 'Amman',
            'slug' => 'm2-'.Str::ulid(), 'approval_status' => 'approved', 'provider_type' => 'individual',
        ]);
        $booking = $customer->bookings()->forceCreate([
            'provider_profile_id' => $profile->id, 'reference' => 'M2-'.Str::ulid(),
            'status' => $status, 'total_amount' => '45.500', 'subtotal_amount' => '45.500',
            'agreed_scope' => 'Synthetic booking scope', 'currency' => 'JOD',
            'customer_notes' => 'Internal fixture notes', 'rejection_reason' => 'Internal fixture reason',
        ]);

        return [$customer, $owner, $booking];
    }

    public function test_booking_and_payment_reads_are_scoped_and_do_not_expose_internal_fields(): void
    {
        [$customer, , $own] = self::reservation();
        [$foreignCustomer, $provider, $foreign] = self::reservation();
        $foreignProject = $foreignCustomer->projects()->create(['title' => 'Legacy foreign project', 'brief' => 'Synthetic']);
        try {
            $own->forceFill(['project_id' => $foreignProject->id])->saveOrFail();
            $this->fail('An unrelated project was linked to the booking.');
        } catch (QueryException $exception) {
            $this->assertContains($exception->errorInfo[1], [1216, 1452]);
        }
        $own->payments()->forceCreate([
            'reference' => 'fixture-'.Str::ulid(), 'method' => 'stripe', 'status' => 'paid',
            'currency' => 'JOD', 'amount' => '45.500', 'transaction_type' => 'charge',
            'external_transaction_id' => 'fixture-'.Str::ulid(), 'idempotency_key' => (string) Str::uuid(),
            'failure_code' => 'internal_code',
        ]);
        $base = '/api/customer/bookings';
        $this->actingAs($customer, 'web')->getJson($base.'?status=confirmed&per_page=1')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', (string) $own->id);
        $this->getJson($base.'/'.$own->id)->assertOk()->assertJsonPath('data.agreed_scope', 'Synthetic booking scope')
            ->assertJsonPath('data.project_id', null)
            ->assertJsonMissingPath('data.customer_notes')->assertJsonMissingPath('data.rejection_reason');
        $this->getJson($base.'/'.$foreign->id)->assertNotFound();
        $this->getJson($base.'/'.$foreign->id.'/payments')->assertNotFound();
        $this->getJson($base.'/'.$foreign->id.'/items')->assertNotFound();
        $this->getJson($base.'/'.$own->id.'/payments?type=charge')->assertOk()->assertJsonPath('data.0.amount', '45.500')
            ->assertJsonMissingPath('data.0.external_transaction_id')->assertJsonMissingPath('data.0.idempotency_key')
            ->assertJsonMissingPath('data.0.failure_code');
        $this->getJson($base.'/'.$own->id.'/payments?type=refund')->assertOk()->assertJsonCount(0, 'data');
        Auth::forgetGuards();
        $this->actingAs($provider, 'web')->getJson($base.'/'.$foreign->id.'/payments')->assertForbidden();
    }

    public function test_delivery_reads_validate_ownership_status_and_private_downloads(): void
    {
        Storage::fake('local');
        [$customer, $provider, $own] = self::reservation();
        [, , $foreign] = self::reservation();
        $file = app(ProviderBookingFiles::class)->stage(UploadedFile::fake()->createWithContent('proof.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD14AAAAASUVORK5CYII=',
        )), 'file');
        $delivery = $own->deliveries()->forceCreate([
            'title' => 'Proof', 'notes' => 'Private fixture', 'delivery_type' => 'draft', 'source_type' => 'upload',
            'original_name' => $file['name'], 'file_reference' => $file['key'], 'mime_type' => $file['mime'],
            'delivered_at' => now(), 'delivered_by_user_id' => $provider->id,
        ]);
        $unsafe = $own->deliveries()->forceCreate([
            'title' => 'External link', 'delivery_type' => 'final', 'source_type' => 'external_link',
            'file_reference' => 'https://user:secret@example.test/fixture', 'delivered_at' => now(), 'delivered_by_user_id' => $provider->id,
        ]);

        $base = '/api/customer/bookings/';
        $url = $base.$own->id.'/deliveries/';
        $this->actingAs($customer, 'web')->getJson(rtrim($url, '/').'?type=draft')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.notes')->assertJsonMissingPath('data.0.file_reference');
        $this->getJson($url.$unsafe->id)->assertOk()->assertJsonPath('data.external_url', null);
        $this->getJson($url.$delivery->id.'/file')->assertOk()->assertDownload('proof.png');
        $this->assertDatabaseHas('marketplace_activity_events', [
            'event_type' => 'customer.booking_delivery.file_accessed', 'subject_id' => $delivery->id,
        ]);
        $this->getJson($base.$foreign->id.'/deliveries/'.$delivery->id.'/file')->assertNotFound();
        $own->forceFill(['status' => 'pending'])->saveOrFail();
        $this->getJson($url.$delivery->id)->assertNotFound();
    }
}
