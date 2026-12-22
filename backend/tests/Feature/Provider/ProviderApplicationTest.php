<?php

namespace Tests\Feature\Provider;

use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\User;
use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\MarketplaceActivityQuery;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class ProviderApplicationTest extends TestCase
{
    use DatabaseTransactions;

    private const ONBOARDING = '/api/provider/onboarding';

    private const REASON = 'Synthetic application decision.';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('provider-evidence');
        config(['logging.default' => 'null']);
    }

    public function test_application_write_failure_reports_without_exposing_query_or_input(): void
    {
        [$user, $profile] = $this->provider();
        $this->asUser($user);
        Log::spy();
        ProviderProfile::updating(fn () => throw new QueryException(
            'mysql', 'update synthetic_fixture set name = ?', ['synthetic-private-name'],
            new \RuntimeException('Synthetic database failure.'),
        ));

        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Synthetic individual'])
            ->assertServiceUnavailable()->assertExactJson(['message' => 'The application could not be saved.']);
        Log::shouldHaveReceived('warning')->once()->with('Provider application could not be saved.', [
            'exception_type' => QueryException::class,
        ]);
        $this->assertNull($profile->fresh()->legal_name);
    }

    public function test_individual_application_freezes_and_approval_is_audited_without_disclosure(): void
    {
        [$user, $profile] = $this->provider();
        $this->asUser($user);
        $this->getJson(self::ONBOARDING)->assertOk()->assertJsonPath('data.approval_status', 'draft');
        $this->postJson(self::ONBOARDING.'/submit')->assertUnprocessable()->assertJsonValidationErrors(['legal_name', 'identity']);
        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Synthetic individual'])->assertOk();
        $this->upload()->assertCreated()->assertJsonPath('data.type', 'identity')->assertDontSee('sha256')->assertDontSee('key');

        $file = $profile->fresh()->evidenceFiles()['identity'];
        $this->assertStringNotContainsString($file['key'], $profile->fresh()->getRawOriginal('verification_documents'));
        $this->postJson(self::ONBOARDING.'/submit')->assertOk()->assertJsonPath('data.application_revision', 1)
            ->assertJsonPath('data.approval_status', 'pending')->assertJsonPath('data.allowed_actions', []);
        $this->assertNotNull($profile->fresh()->submitted_at);
        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Frozen'])->assertConflict();
        $this->upload()->assertConflict();
        $this->deleteJson(self::ONBOARDING.'/documents/identity')->assertConflict();
        $this->postJson(self::ONBOARDING.'/submit')->assertConflict();

        $application = $this->adminPath($profile);
        $bytesUrl = $application.'/1/documents/identity';
        $this->getJson($bytesUrl)->assertForbidden();
        $admin = $this->admin();
        $this->asUser($admin);
        $this->getJson($application)->assertOk()->assertJsonPath('data.documents.0.type', 'identity')
            ->assertJsonMissingPath('data.allowed_actions')->assertDontSee($file['key']);
        $this->getJson($application.'/2/documents/identity')->assertNotFound();
        $this->getJson($bytesUrl)->assertOk()->assertDownload('verification-identity.png')
            ->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'no-store, private');
        $access = MarketplaceActivityEvent::where('event_type', MarketplaceActivityEvent::PRIVATE_EVIDENCE_ACCESS)->sole();
        $this->assertSame($admin->id, $access->actor_id);
        $this->assertSame(['revision' => 1, 'slot' => 'identity'], $access->provider_review_context);
        $this->assertArrayNotHasKey('provider_review_context', $access->toArray());
        $this->getJson('/api/admin/activity')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/audit-log')->assertOk()->assertJsonCount(0, 'data');
        $window = new BookingCreationWindow(CarbonImmutable::now()->subHour(), CarbonImmutable::now()->addHour());
        $this->assertSame(0, app(MarketplaceActivityQuery::class)->auditCount($window));

        $review = $this->reviewPath($profile);
        $this->patchJson($review, ['status' => 'approved', 'reason' => self::REASON])
            ->assertUnprocessable()->assertJsonValidationErrors('application_revision');
        $this->decide($profile, 'approved', 2)->assertConflict();
        $this->decide($profile, 'approved', 1)->assertOk()->assertExactJson(['data' => ['id' => $profile->id, 'approval_status' => 'approved']]);
        $event = MarketplaceActivityEvent::where('event_type', 'provider.approved')->sole();
        $this->assertSame(['revision' => 1, 'reason' => self::REASON, 'evidence' => ['identity' => $file['sha256']]], $event->provider_review_context);
        $this->assertStringNotContainsString(self::REASON, $event->getRawOriginal('provider_review_context'));
        $this->getJson($application)->assertOk()->assertJsonPath('data.decision_reason', self::REASON);
        $this->getJson($bytesUrl)->assertNotFound();
        $this->getJson('/api/admin/activity')->assertOk()->assertJsonCount(1, 'data')->assertDontSee(self::REASON);
        $this->assertSame(1, app(MarketplaceActivityQuery::class)->auditCount($window));

        $this->asUser($user);
        $this->patchJson(self::ONBOARDING, ['provider_type' => 'business'])->assertConflict();
        $this->assertTrue(ProviderProfile::operational()->whereKey($profile->id)->exists());
    }

    public static function authorityCases(): array
    {
        return [['named_in_registration', false], ['separate_authorization', true]];
    }

    #[DataProvider('authorityCases')]
    public function test_business_authority_and_rejected_resubmission(string $basis, bool $needsAuthorization): void
    {
        [$user, $profile] = $this->provider('business');
        $this->asUser($user);
        $required = ['identity', 'business_registration'];
        if ($needsAuthorization) {
            $required[] = 'business_authorization';
        }
        $this->patchJson(self::ONBOARDING, [
            'legal_name' => 'Synthetic representative',
            'business_legal_name' => 'Synthetic company',
            'business_registration_number' => 'SYNTHETIC-01',
            'business_authority_basis' => $basis,
        ])->assertOk()->assertJsonPath('data.required_documents', $required);
        $this->upload('identity', $this->image('jpeg'))->assertCreated()->assertJsonPath('data.mime_type', 'image/jpeg');
        $this->upload('business_registration', $this->image('webp'))->assertCreated()->assertJsonPath('data.mime_type', 'image/webp');
        if ($needsAuthorization) {
            $this->postJson(self::ONBOARDING.'/submit')->assertUnprocessable()->assertJsonValidationErrors('business_authorization');
            $this->upload('business_authorization')->assertCreated();
        } else {
            $this->upload('business_authorization')->assertUnprocessable()->assertJsonValidationErrors('type');
        }
        $this->postJson(self::ONBOARDING.'/submit')->assertOk()->assertJsonPath('data.application_revision', 1);

        $admin = $this->admin();
        $this->asUser($admin);
        $this->decide($profile, 'rejected', 1)->assertOk();
        $this->asUser($user);
        $this->getJson(self::ONBOARDING)->assertOk()->assertJsonPath('data.rejection_reason', self::REASON);
        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Corrected synthetic name'])->assertOk();
        $this->deleteJson(self::ONBOARDING.'/documents/identity')->assertNoContent();
        $this->deleteJson(self::ONBOARDING.'/documents/identity')->assertNotFound();
        $this->upload()->assertCreated();
        $this->postJson(self::ONBOARDING.'/submit')->assertOk()->assertJsonPath('data.application_revision', 2)
            ->assertJsonPath('data.rejection_reason', null);
        $this->asUser($admin);
        $this->getJson($this->adminPath($profile).'/1/documents/identity')->assertNotFound();
        $this->decide($profile, 'approved', 1)->assertConflict();
        $this->decide($profile, 'approved', 2)->assertOk();
    }

    public function test_invalid_images_and_private_orphan_reconciliation(): void
    {
        [$user, $profile] = $this->provider();
        $this->asUser($user);
        $this->upload('identity', UploadedFile::fake()->createWithContent('invalid.png', 'not an image'))
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload('identity', UploadedFile::fake()->create('oversized.png', 5121, 'image/png'))
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $fixture = $this->image();
        $png = file_get_contents($fixture->getRealPath());
        $this->upload('identity', UploadedFile::fake()->createWithContent('truncated.png', substr($png, 0, 33)))
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload('identity', UploadedFile::fake()->createWithContent('too-many-pixels.png', substr_replace($png, pack('N', 20000000), 16, 4)))
            ->assertUnprocessable()->assertJsonValidationErrors('file');

        $text = 'Comment'.chr(0).'synthetic marker';
        $chunk = 'tEXt'.$text;
        $withMetadata = substr($png, 0, 33).pack('N', strlen($text)).$chunk.pack('N', crc32($chunk)).substr($png, 33);
        $this->upload('identity', UploadedFile::fake()->createWithContent('metadata.png', $withMetadata))->assertCreated();
        $disk = Storage::disk('provider-evidence');
        $previous = $profile->fresh()->evidenceFiles()['identity']['key'];
        $this->assertStringNotContainsString('synthetic marker', $disk->get($previous));
        $this->upload()->assertCreated();
        $retained = $profile->fresh()->evidenceFiles()['identity']['key'];
        $this->assertNotSame($previous, $retained);
        $disk->assertMissing($previous);

        ProviderProfile::updating(fn () => false);
        $this->upload()->assertServerError();
        $this->assertSame($retained, $profile->fresh()->evidenceFiles()['identity']['key']);
        $orphan = array_values(array_diff($disk->allFiles(), [$retained]))[0];
        $this->assertNotSame($orphan, $retained);
        $disk->put('unmanaged.txt', 'synthetic unmanaged file');
        $this->artisan('provider:evidence-reconcile')->expectsOutput('Removed 0 unreferenced Provider evidence files.')->assertSuccessful();
        touch($disk->path($orphan), now()->subDays(2)->timestamp);
        touch($disk->path($retained), now()->subDays(2)->timestamp);
        clearstatcache();
        $this->artisan('provider:evidence-reconcile')->expectsOutput('Removed 1 unreferenced Provider evidence files.')->assertSuccessful();
        $disk->assertMissing($orphan);
        $disk->assertExists([$retained, 'unmanaged.txt']);
    }

    public function test_ineligible_access_and_draft_filtering_preserve_admin_counts(): void
    {
        [$other, $otherProfile] = $this->provider();
        [$user, $draft] = $this->provider(verified: false);
        $this->getJson(self::ONBOARDING)->assertUnauthorized();
        $this->asUser($user);
        $this->getJson(self::ONBOARDING)->assertOk()->assertJsonPath('data.allowed_actions', ['resend_verification']);
        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Forbidden'])->assertForbidden();
        $this->asUser($other);
        $this->patchJson(self::ONBOARDING, ['user_id' => $user->id])->assertUnprocessable();
        $this->getJson($this->adminPath($draft))->assertForbidden();
        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Synthetic'])->assertOk();
        $this->upload()->assertCreated();
        $this->postJson(self::ONBOARDING.'/submit')->assertOk();

        $this->asUser($this->admin());
        $this->getJson('/api/admin/providers')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $otherProfile->id);
        $this->getJson('/api/admin/providers?status=draft')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $draft->id);
        $this->getJson('/api/admin/dashboard')->assertOk()->assertJsonPath('metrics.pending_providers', 1);
    }

    public function test_type_change_removes_incompatible_files_and_identity_cannot_become_legacy(): void
    {
        [$user, $profile] = $this->provider('business');
        $this->asUser($user);
        $this->patchJson(self::ONBOARDING, [
            'business_legal_name' => 'Synthetic company',
            'business_registration_number' => 'SYNTHETIC-02',
            'business_authority_basis' => 'named_in_registration',
        ])->assertOk();
        $this->upload()->assertCreated();
        $this->upload('business_registration')->assertCreated();
        $files = $profile->fresh()->evidenceFiles();
        $this->patchJson(self::ONBOARDING, ['provider_type' => null])->assertUnprocessable()->assertJsonValidationErrors('provider_type');
        $this->patchJson(self::ONBOARDING, ['provider_type' => 'individual'])->assertOk()
            ->assertJsonPath('data.business_legal_name', null)->assertJsonPath('data.business_authority_basis', null)
            ->assertJsonCount(1, 'data.documents');
        Storage::disk('provider-evidence')->assertMissing($files['business_registration']['key']);
        Storage::disk('provider-evidence')->assertExists($files['identity']['key']);
    }

    public function test_legacy_approval_keeps_its_contract_without_grandfathering_unverified_accounts(): void
    {
        [$user, $profile] = $this->provider(verified: false);
        $profile->forceFill(['provider_type' => null, 'approval_status' => 'pending'])->saveOrFail();
        $this->asUser($this->admin());
        $this->patchJson($this->reviewPath($profile), ['status' => 'approved', 'reason' => self::REASON])->assertOk();
        $this->assertNotNull($profile->fresh()->reviewed_at);
        $this->assertFalse(ProviderProfile::operational()->whereKey($profile->id)->exists());
        $user->markEmailAsVerified();
        $this->assertTrue(ProviderProfile::operational()->whereKey($profile->id)->exists());
    }

    public function test_corrupt_evidence_blocks_download_and_approval_and_audit_failure_rolls_back_decision(): void
    {
        [$user, $profile] = $this->provider();
        $this->asUser($user);
        $this->patchJson(self::ONBOARDING, ['legal_name' => 'Synthetic identity'])->assertOk();
        $this->upload()->assertCreated();
        $this->postJson(self::ONBOARDING.'/submit')->assertOk();
        $disk = Storage::disk('provider-evidence');
        $key = $profile->fresh()->evidenceFiles()['identity']['key'];
        $bytes = $disk->get($key);
        $disk->put($key, 'corrupt');
        $this->asUser($this->admin());
        $url = $this->adminPath($profile).'/1/documents/identity';
        $this->getJson($url)->assertNotFound();
        $this->decide($profile, 'approved', 1)->assertConflict();
        $disk->put($key, $bytes);
        MarketplaceActivityEvent::creating(fn () => false);
        $this->getJson($url)->assertServerError();
        $this->decide($profile, 'approved', 1)->assertServerError();
        $this->assertSame('pending', $profile->fresh()->approval_status);
        $this->assertNull($profile->fresh()->reviewed_at);
        $this->assertDatabaseCount('marketplace_activity_events', 0);
    }

    private function provider(string $type = 'individual', bool $verified = true): array
    {
        $user = User::factory()->create(['role' => 'provider', 'status' => 'active', 'email_verified_at' => $verified ? now() : null]);
        $profile = $user->providerProfile()->forceCreate([
            'provider_type' => $type, 'approval_status' => 'draft',
            'display_name' => 'Synthetic Provider', 'city' => 'Amman', 'slug' => 'm13-'.Str::ulid(),
        ]);

        return [$user, $profile];
    }

    private function asUser(User $user): void
    {
        Auth::forgetGuards();
        $this->actingAs($user, 'web');
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin', 'status' => 'active']);
    }

    private function adminPath(ProviderProfile $profile): string
    {
        return '/api/admin/providers/'.$profile->id.'/application';
    }

    private function reviewPath(ProviderProfile $profile): string
    {
        return '/api/admin/providers/'.$profile->id.'/approval';
    }

    private function decide(ProviderProfile $profile, string $decision, int $revision)
    {
        return $this->patchJson($this->reviewPath($profile), ['status' => $decision, 'reason' => self::REASON, 'application_revision' => $revision]);
    }

    private function upload(string $type = 'identity', ?UploadedFile $image = null)
    {
        return $this->post(self::ONBOARDING.'/documents', ['type' => $type, 'file' => $image ?? $this->image()], ['Accept' => 'application/json']);
    }

    private function image(string $format = 'png'): UploadedFile
    {
        $encode = 'image'.$format;
        $image = imagecreatetruecolor(4, 4);
        ob_start();
        try {
            $encode($image);

            return UploadedFile::fake()->createWithContent('synthetic.'.$format, ob_get_contents());
        } finally {
            ob_end_clean();
        }
    }
}
