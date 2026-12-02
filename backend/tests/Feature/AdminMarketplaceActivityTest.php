<?php

namespace Tests\Feature;

use App\Actions\Admin\ReviewProvider;
use App\Actions\Fortify\CreateNewUser;
use App\Models\Booking;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\Space;
use App\Models\User;
use App\Services\Admin\RecordMarketplaceActivity;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Psr\Log\NullLogger;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class AdminMarketplaceActivityTest extends TestCase
{
    use DatabaseTransactions;

    private const ACTIVITY = '/api/admin/activity';

    private const AUDIT = '/api/admin/audit-log';

    private const REASON = 'A private administrative rationale';

    protected function connectionsToTransact(): array
    {
        return $this->name() === 'test_concurrent_provider_decisions_record_only_the_committed_winner' ? [] : [null];
    }

    public function test_all_verified_write_paths_emit_only_bounded_committed_events(): void
    {
        Log::shouldReceive('channel')->with('single')->andReturn(new NullLogger);
        $admin = $this->signIn();
        $registration = app(CreateNewUser::class)->create([
            'name' => 'Registered customer', 'email' => 'activity-registration@example.test',
            'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
        ]);
        $accountUrl = '/api/admin/users/'.$registration->id.'/status';
        $this->patchJson($accountUrl, $this->decision('suspended'))->assertOk();
        $this->patchJson($accountUrl, $this->decision('suspended'))->assertConflict();
        $this->patchJson($accountUrl, $this->decision('active'))->assertOk();
        $this->patchJson($accountUrl, $this->decision('suspended'))->assertOk();

        [$approved, $rejected] = [$this->provider(), $this->provider()];
        $this->patchJson('/api/admin/providers/'.$approved->id.'/approval', $this->decision('approved'))->assertOk();
        $this->patchJson('/api/admin/providers/'.$approved->id.'/approval', $this->decision('rejected'))->assertConflict();
        $this->patchJson('/api/admin/providers/'.$rejected->id.'/approval', $this->decision('rejected'))->assertOk();

        $category = $this->postJson('/api/admin/categories', ['name' => 'Capture taxonomy', 'slug' => 'capture-taxonomy', 'is_active' => true])
            ->assertCreated()->json('data.id');
        $this->patchJson('/api/admin/categories/'.$category, ['is_active' => false])->assertOk();
        $this->patchJson('/api/admin/categories/'.$category, ['is_active' => false, 'description' => 'not a status event'])->assertOk();
        $this->patchJson('/api/admin/categories/'.$category, ['is_active' => true])->assertOk();
        $disposable = $this->postJson('/api/admin/categories', ['name' => 'Disposable taxonomy', 'slug' => 'disposable-taxonomy'])
            ->assertCreated()->json('data.id');
        $this->deleteJson('/api/admin/categories/'.$disposable)->assertNoContent();

        $space = (new Space)->forceFill([
            'provider_profile_id' => $approved->id, 'category_id' => $category, 'title' => 'Fixture listing', 'slug' => 'activity-space',
            'hourly_rate' => 30, 'address' => 'Fixture address', 'city' => 'Amman', 'capacity' => 3, 'status' => 'draft',
        ]);
        $space->save();
        $catalog = '/api/admin/catalog/spaces/'.$space->id.'/status';
        $this->patchJson($catalog, $this->decision('published'))->assertOk();
        $this->patchJson($catalog, $this->decision('hidden'))->assertOk();

        $booking = (new Booking)->forceFill([
            'customer_id' => $registration->id, 'provider_profile_id' => $approved->id, 'reference' => 'ACTIVITY-REVIEW',
            'status' => 'pending', 'subtotal_amount' => 25, 'total_amount' => 25, 'agreed_scope' => 'Fixture',
        ]);
        $booking->save();
        $review = (new Review)->forceFill(['booking_id' => $booking->id, 'rating' => 3, 'status' => 'published']);
        $review->save();
        $this->patchJson('/api/admin/reviews/'.$review->id.'/status', $this->decision('hidden'))->assertOk();
        $this->assertSame(self::REASON, $review->fresh()->moderation_reason);

        $events = MarketplaceActivityEvent::query()->orderBy('id')->get();
        $this->assertSame([
            'user.registered', 'account.suspended', 'account.reactivated', 'account.suspended',
            'provider.approved', 'provider.rejected', 'category.created', 'category.status_changed',
            'category.status_changed', 'category.created', 'category.deleted', 'catalog.published', 'catalog.hidden', 'review.status_changed',
        ], $events->pluck('event_type')->all());
        $this->assertSame((string) $registration->id, (string) $events->first()->actor_id);
        $this->assertSame((string) $admin->id, (string) $events->last()->actor_id);
        $this->assertSame(['to' => 'hidden', 'from' => 'published'], $events->last()->metadata);

        $feed = $this->getJson(self::ACTIVITY.'?type=category.deleted')->assertOk()
            ->assertJsonPath('data.0.destination', null)->assertJsonMissingPath('data.0.actor_id');
        $this->assertCount(1, $feed->json('data'));
        $this->getJson(self::AUDIT.'?actor_id='.$admin->id)->assertOk()->assertJsonCount(13, 'data')
            ->assertJsonPath('data.0.actor_id', (string) $admin->id)
            ->assertDontSee(self::REASON)->assertDontSee('activity-registration@example.test')->assertDontSee('creation_key');
    }

    public function test_failed_event_persistence_rolls_back_business_write_and_skips_success_log(): void
    {
        $this->signIn();
        $profile = $this->provider();
        MarketplaceActivityEvent::creating(fn (): bool => false);
        Log::shouldReceive('channel')->with('single')->never();
        Log::shouldReceive('error')->once();
        $this->patchJson('/api/admin/providers/'.$profile->id.'/approval', $this->decision('approved'))->assertStatus(500);
        $this->assertSame('pending', $profile->fresh()->approval_status);
        $this->assertDatabaseCount('marketplace_activity_events', 0);

        try {
            app(CreateNewUser::class)->create([
                'name' => 'Rollback', 'email' => 'activity-rollback@example.test',
                'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
            ]);
            $this->fail('The registration should have rolled back.');
        } catch (\LogicException) {
            $this->assertDatabaseMissing('users', ['email' => 'activity-rollback@example.test']);
        }
    }

    public function test_creation_identity_is_unique(): void
    {
        $user = app(CreateNewUser::class)->create([
            'name' => 'Unique family', 'email' => 'activity-unique@example.test',
            'password' => 'Synthetic-password-2026!', 'password_confirmation' => 'Synthetic-password-2026!',
        ]);
        try {
            DB::transaction(fn () => app(RecordMarketplaceActivity::class)->record('user.registered', 'users', $user, $user->id));
            $this->fail('A duplicate creation event must be rejected.');
        } catch (UniqueConstraintViolationException) {
            $this->assertDatabaseCount('marketplace_activity_events', 1);
        }
    }

    public function test_feed_validates_filters_and_paginates_across_microseconds_without_extra_record_queries(): void
    {
        $this->getJson(self::ACTIVITY)->assertUnauthorized();
        $this->getJson(self::AUDIT)->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'customer']))->getJson(self::AUDIT)->assertForbidden();
        $admin = $this->signIn();
        $profile = $this->provider();
        foreach ([
            '?cursor=invalid', '?type=financial.refund', '?subject_id=1', '?search=18446744073709551616',
            '?from=2026-01-01T00:00:00Z&before=2026-12-01T00:00:00Z', '?actor_id=1', '?per_page=51',
        ] as $query) {
            $this->getJson(self::ACTIVITY.$query)->assertUnprocessable();
        }
        $this->getJson(self::AUDIT.'?type=user.registered')->assertUnprocessable();
        $this->getJson(self::ACTIVITY)->assertOk()->assertJsonCount(0, 'data')
            ->assertJsonPath('coverage.historical_coverage', 'unavailable');

        $ids = [];
        foreach (['100000', '100000', '200000'] as $micros) {
            $this->travelTo(CarbonImmutable::parse('2026-12-02T10:00:00.'.$micros.'Z'));
            DB::transaction(fn () => app(RecordMarketplaceActivity::class)->record('provider.approved', 'providers', $profile, $admin->id, 'pending', 'approved'));
            $ids[] = (string) MarketplaceActivityEvent::query()->orderByDesc('id')->value('id');
        }
        $this->travelTo(CarbonImmutable::parse('2026-12-02T10:00:01Z'));
        $path = self::ACTIVITY.'?'.http_build_query([
            'per_page' => 1, 'sort' => 'oldest', 'category' => 'providers', 'subject_type' => 'providers', 'subject_id' => $profile->id,
        ]);
        $page = $this->getJson($path)->assertOk()->assertJsonPath('data.0.id', $ids[0])
            ->assertJsonPath('data.0.occurred_at', '2026-12-02T10:00:00.100000Z');
        $this->json('GET', $path, ['cursor' => 'e30'])->assertOk()->assertJsonPath('data.0.id', $ids[0]);
        $second = $this->getJson($page->json('next_page_url'))->assertOk()->assertJsonPath('data.0.id', $ids[1])
            ->assertJsonPath('before', $page->json('before'));
        $this->getJson($second->json('next_page_url'))->assertOk()->assertJsonPath('data.0.id', $ids[2])
            ->assertJsonPath('next_page_url', null);
        $this->getJson($second->json('prev_page_url'))->assertOk()->assertJsonPath('data.0.id', $ids[0]);

        DB::enableQueryLog();
        try {
            $this->getJson(self::AUDIT.'?search='.$ids[0])->assertOk()->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.destination.path', '/providers/'.$profile->id);
            $this->getJson(self::AUDIT)->assertOk()->assertJsonCount(3, 'data');
            $this->assertCount(4, DB::getQueryLog());
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    }

    public function test_concurrent_provider_decisions_record_only_the_committed_winner(): void
    {
        $db = DB::connection();
        $server = $db->selectOne('SELECT VERSION() version, @@port port, DATABASE() db, CONNECTION_ID() id');
        $this->assertSame(['8.0.46', 3307, 'marketplace_app_test', '127.0.0.1'],
            [$server->version, (int) $server->port, $server->db, $db->getConfig('host')]);
        $this->assertTrue(app()->environment('testing'));
        $admin = $this->signIn();
        $profile = $this->provider();
        Log::shouldReceive('channel')->with('single')->andReturn(new NullLogger);
        $worker = new Process([PHP_BINARY, '-r', <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
            $db = $app['db']->connection();
            $server = $db->selectOne('SELECT VERSION() version, @@port port, DATABASE() db, CONNECTION_ID() id');
            if (!$app->environment('testing') || $db->getConfig('host') !== '127.0.0.1'
                || [$server->version, (int) $server->port, $server->db] !== ['8.0.46', 3307, 'marketplace_app_test']) exit(2);
            echo 'CONNECTION='.$server->id.PHP_EOL;
            try {
                $app->make(App\Actions\Admin\ReviewProvider::class)->execute($argv[1], (int) $argv[2], 'rejected', 'Concurrent decision');
                echo 'RESULT=accepted';
            } catch (Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $error) {
                echo 'RESULT='.$error->getStatusCode();
            }
            PHP, '--', (string) $profile->id, (string) $admin->id], base_path(), timeout: 15);

        try {
            $db->beginTransaction();
            app(ReviewProvider::class)->execute((string) $profile->id, $admin->id, 'approved', self::REASON);
            $worker->start();
            $buffer = '';
            $workerId = 0;
            $this->assertTrue($worker->waitUntil(function (string $type, string $chunk) use (&$buffer, &$workerId): bool {
                $buffer .= $chunk;
                if (preg_match('/^CONNECTION=(\d+)\R/m', $buffer, $match)) {
                    $workerId = (int) $match[1];
                }

                return $workerId !== 0;
            }));
            $this->assertNotSame((int) $server->id, $workerId);
            $deadline = microtime(true) + 5;
            $waiting = false;
            do {
                foreach ($db->select('SHOW FULL PROCESSLIST') as $process) {
                    if ((int) $process->Id === $workerId && str_contains(strtolower($process->Info ?? ''), 'for update')) {
                        $waiting = true;
                        break 2;
                    }
                }
                usleep(20000);
            } while ($worker->isRunning() && microtime(true) < $deadline);
            $this->assertTrue($waiting);
            $db->commit();
            $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
            $this->assertStringContainsString('RESULT=409', $worker->getOutput());
            $this->assertSame(['provider.approved'], MarketplaceActivityEvent::query()
                ->where('subject_type', 'providers')->where('subject_id', $profile->id)->pluck('event_type')->all());
        } finally {
            if ($db->transactionLevel() > 0) {
                $db->rollBack();
            }
            if ($worker->isStarted() && $worker->isRunning()) {
                $worker->stop(1);
            }
            MarketplaceActivityEvent::query()->where('subject_type', 'providers')->where('subject_id', $profile->id)->delete();
            $profile->forceDelete();
            User::query()->whereKey([$profile->user_id, $admin->id])->forceDelete();
        }
    }

    private function provider(): ProviderProfile
    {
        $profile = (new ProviderProfile)->forceFill([
            'user_id' => User::factory()->create(['role' => 'provider', 'status' => 'active'])->id,
            'display_name' => 'Activity Provider', 'slug' => 'activity-'.fake()->unique()->uuid(), 'city' => 'Amman', 'approval_status' => 'pending',
        ]);
        $profile->save();

        return $profile;
    }

    private function signIn(): User
    {
        $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
        $this->actingAs($admin);

        return $admin;
    }

    private function decision(string $status): array
    {
        return ['status' => $status, 'reason' => self::REASON];
    }
}
