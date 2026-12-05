<?php

namespace Tests\Feature\Provider;

use App\Actions\Admin\UpdateReviewStatus;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\User;
use App\Services\Provider\ProviderAi;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class ProviderReviewConcurrencyTest extends TestCase
{
    public function test_m4_endpoints_require_authentication(): void
    {
        foreach (['reviews', 'reviews/summary', 'alerts', 'activity', 'dashboard', 'dashboard/registry',
            'dashboard/operational-queue', 'analytics', 'analytics/export', 'ai/tools'] as $path) {
            $this->getJson('/api/provider/'.$path)->assertUnauthorized();
        }
        $this->postJson('/api/provider/reviews/1/reply', ['reply' => 'Test'])->assertUnauthorized();
        $this->postJson('/api/provider/ai/provider-profile')->assertUnauthorized();
    }

    public function test_simultaneous_replies_and_admin_moderation_share_the_review_lock(): void
    {
        $connection = DB::connection();
        $this->verifyDatabase($connection);
        [$owner, $profile] = ProviderCatalogTest::provider();
        $reviews = [];
        $admin = null;
        try {
            $reviews[] = ProviderReviewTest::review($profile);
            $reviews[] = ProviderReviewTest::review($profile);
            [$duplicate, $moderated] = $reviews;
            $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
            $uri = fn (Review $review): string => '/api/provider/reviews/'.$review->id.'/reply';
            $first = $this->worker($owner, $uri($duplicate), ['reply' => 'First']);
            $second = $this->worker($owner, $uri($duplicate), ['reply' => 'Second']);
            $connection->beginTransaction();
            ProviderProfile::query()->lockForUpdate()->findOrFail($profile->id);
            $this->withWaitingWorkers($connection, [$first, $second], 'provider_profiles', fn () => $connection->commit());
            $results = [$this->workerStatus($first), $this->workerStatus($second)];
            sort($results);
            $this->assertSame([201, 409], $results);
            $this->assertSame(1, MarketplaceActivityEvent::query()->where('event_type', 'provider.review.replied')
                ->where('actor_id', $owner->id)->where('subject_id', $duplicate->id)->count());

            $reply = $this->worker($owner, $uri($moderated), ['reply' => 'Waiting']);
            $connection->beginTransaction();
            Review::query()->lockForUpdate()->findOrFail($moderated->id);
            $this->withWaitingWorkers($connection, [$reply], 'reviews', function () use ($connection, $moderated, $admin): void {
                app(UpdateReviewStatus::class)->execute((string) $moderated->id, $admin->id, 'hidden', 'Synthetic moderation');
                $connection->commit();
            });
            $this->assertSame(409, $this->workerStatus($reply));
            $this->assertNull($moderated->fresh()->provider_reply);
        } finally {
            foreach ($reviews as $review) {
                $booking = $review->booking;
                $customer = $booking->customer;
                $review->forceDelete();
                $booking->delete();
                $customer->forceDelete();
            }
            MarketplaceActivityEvent::query()->whereIn('actor_id', array_filter([$owner->id, $admin?->id]))->delete();
            $admin?->forceDelete();
            $profile->forceDelete();
            $owner->forceDelete();
        }
    }

    public function test_simultaneous_ai_attempts_consume_only_one_remaining_use(): void
    {
        $connection = DB::connection();
        $this->verifyDatabase($connection);
        [$owner, $profile] = ProviderCatalogTest::provider();
        try {
            $owner->aiSubscriptions()->forceCreate([
                'plan_code' => ProviderAi::TRIAL_PLAN, 'status' => 'active', 'usage_limit' => 1,
                'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(), 'price_amount' => '0.000', 'currency' => 'JOD',
            ]);
            $uri = '/api/provider/ai/provider-profile';
            $first = $this->worker($owner, $uri);
            $second = $this->worker($owner, $uri);
            $connection->beginTransaction();
            ProviderProfile::query()->lockForUpdate()->findOrFail($profile->id);
            $this->withWaitingWorkers($connection, [$first, $second], 'provider_profiles', fn () => $connection->commit());
            $results = [$this->workerStatus($first), $this->workerStatus($second)];
            sort($results);
            $this->assertSame([200, 429], $results);
            $this->assertSame(1, MarketplaceActivityEvent::query()->where('event_type', 'provider.ai.attempt_reserved')
                ->where('actor_id', $owner->id)->where('subject_id', $profile->id)->count());
        } finally {
            MarketplaceActivityEvent::query()->where('actor_id', $owner->id)->delete();
            $owner->aiSubscriptions()->delete();
            $profile->forceDelete();
            $owner->forceDelete();
        }
    }

    private function verifyDatabase(Connection $connection): void
    {
        $server = $connection->selectOne('SELECT VERSION() version, DATABASE() schema_name, @@port port, @@server_uuid uuid, CURRENT_USER() account, CURRENT_ROLE() active_role');
        $this->assertTrue(app()->environment('testing'));
        $this->assertSame('mysql', $connection->getDriverName());
        $this->assertSame('127.0.0.1', $connection->getConfig('host'));
        $this->assertSame(33319, (int) $server->port);
        $this->assertSame('marketplace_app_provider_test', $server->schema_name);
        $this->assertSame('8.0.46', $server->version);
        $this->assertSame(getenv('CONCURRENCY_TEST_DB_SERVER_UUID'), $server->uuid);
        $this->assertStringStartsWith($connection->getConfig('username').'@', $server->account);
        $this->assertSame('NONE', $server->active_role);
    }

    private function withWaitingWorkers(Connection $connection, array $workers, string $table, callable $release): void
    {
        try {
            $sessions = [];
            foreach ($workers as $worker) {
                $worker->start();
                $output = '';
                $this->assertTrue($worker->waitUntil(function (string $type, string $chunk) use (&$output): bool {
                    $output .= $chunk;

                    return preg_match('/READY=(\d+)\R/', $output) === 1;
                }), $output);
                preg_match('/READY=(\d+)/', $output, $match);
                $sessions[] = (int) $match[1];
            }
            $deadline = microtime(true) + 5;
            do {
                $waiting = array_filter($connection->select('SHOW FULL PROCESSLIST'), fn (object $row): bool => in_array((int) $row->Id, $sessions, true) && str_contains(strtolower($row->Info ?? ''), $table)
                    && str_contains(strtolower($row->Info ?? ''), 'for update'));
                if (count($waiting) === count($workers)) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
            $this->assertCount(count($workers), $waiting);
            $release();
        } finally {
            if ($connection->transactionLevel() > 0) {
                $connection->rollBack();
                foreach ($workers as $worker) {
                    if ($worker->isRunning()) {
                        $worker->stop(1);
                    }
                }
            }
        }
    }

    private function workerStatus(Process $worker): int
    {
        $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
        $this->assertMatchesRegularExpression('/RESULT=\d+/', $worker->getOutput());
        preg_match('/RESULT=(\d+)/', $worker->getOutput(), $match);

        return (int) $match[1];
    }

    private function worker(User $owner, string $uri, array $fields = []): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $app = require 'bootstrap/app.php';
            $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
            $kernel->bootstrap();
            $db = $app->make('db')->connection();
            $server = $db->selectOne('SELECT CONNECTION_ID() id, VERSION() version, DATABASE() schema_name, @@port port, @@server_uuid uuid, CURRENT_USER() account, CURRENT_ROLE() active_role');
            if (!$app->environment('testing') || $db->getDriverName() !== 'mysql' || $db->getConfig('host') !== '127.0.0.1'
                || (int) $server->port !== 33319 || $server->schema_name !== 'marketplace_app_provider_test'
                || $server->version !== '8.0.46' || $server->uuid !== getenv('CONCURRENCY_TEST_DB_SERVER_UUID')
                || !str_starts_with($server->account, $db->getConfig('username').'@') || $server->active_role !== 'NONE') {
                exit(2);
            }
            [, $actorId, $uri, $fields] = $argv;
            config(['services.openai.key' => 'm4-test-key', 'cache.default' => 'array']);
            Illuminate\Support\Facades\Http::preventStrayRequests();
            Illuminate\Support\Facades\Http::fake(['api.openai.com/*' => Illuminate\Support\Facades\Http::response([
                'status' => 'completed',
                'output' => [['type' => 'message', 'content' => [['type' => 'output_text', 'text' => '{"advice":["Clarify the profile headline."]}']]]],
            ])]);
            $actor = App\Models\User::findOrFail($actorId);
            $request = Illuminate\Http\Request::create($uri, 'POST', json_decode(base64_decode($fields), true, flags: JSON_THROW_ON_ERROR),
                server: ['HTTP_ACCEPT' => 'application/json']);
            $app->instance('request', $request);
            Illuminate\Support\Facades\Auth::guard('web')->setUser($actor);
            echo 'READY='.$server->id.PHP_EOL;
            flush();
            echo 'RESULT='.$kernel->handle($request)->getStatusCode().PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', (string) $owner->id, $uri, base64_encode(json_encode($fields, JSON_THROW_ON_ERROR))], base_path(), timeout: 15);
    }
}
