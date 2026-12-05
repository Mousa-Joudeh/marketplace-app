<?php

namespace Tests\Feature\Provider;

use App\Models\Booking;
use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class ProviderBookingConcurrencyTest extends TestCase
{
    public function test_booking_confirmation_and_delivery_writes_serialize_on_mysql(): void
    {
        $db = DB::connection();
        $this->verifyDatabase($db);
        [$owner, $profile] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $space = ProviderCatalogTest::space($profile, $category);
        $bookings = [];

        try {
            $profile->availabilities()->create([
                'kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '12:00',
            ]);
            foreach (['06', '06', '07'] as $hour) {
                $bookings[] = ProviderAvailabilityTest::booking(
                    $profile, 'pending', "2090-01-02 $hour:00:00", "2090-01-02 $hour:30:00", ['space_id' => $space->id],
                );
            }
            [$first, $second, $third] = $bookings;
            $accept = fn (Booking $booking) => '/api/provider/bookings/'.$booking->id.'/accept';
            $results = $this->race($db, $profile, [
                $this->worker($owner->id, $accept($first)),
                $this->worker($owner->id, $accept($second)),
            ]);
            sort($results);
            $this->assertSame([200, 409], $results);
            $this->assertSame(1, $profile->bookings()->where('status', 'confirmed')->count());

            [$confirmation, $block] = $this->race($db, $profile, [
                $this->worker($owner->id, $accept($third)),
                $this->worker($owner->id, '/api/provider/availability', [
                    'kind' => 'blocked', 'starts_at' => '2090-01-02T10:00:00+03:00', 'ends_at' => '2090-01-02T10:30:00+03:00',
                ]),
            ]);
            $this->assertContains([$confirmation, $block], [[200, 409], [409, 201]]);

            $confirmed = $profile->bookings()->whereKey([$first->id, $second->id])->where('status', 'confirmed')->firstOrFail();
            $uri = '/api/provider/bookings/'.$confirmed->id.'/deliveries';
            $draft = ['title' => 'Preview', 'delivery_type' => 'draft', 'external_url' => 'https://example.test/preview'];
            $id = $this->actingAs($owner, 'web')->postJson($uri, $draft)->assertCreated()->json('data.id');
            $successor = ['title' => 'Final', 'delivery_type' => 'final', 'previous_delivery_id' => $id, 'external_url' => 'https://example.test/final'];
            $results = $this->race($db, $profile, [
                $this->worker($owner->id, $uri, $successor),
                $this->worker($owner->id, $uri, $successor),
            ]);
            sort($results);
            $this->assertSame([201, 409], $results);
            $this->assertSame(1, $confirmed->deliveries()->where('previous_delivery_id', $id)->count());
        } finally {
            foreach ($bookings as $booking) {
                $customer = $booking->customer;
                foreach ($booking->deliveries()->orderByDesc('id')->get() as $delivery) {
                    $delivery->delete();
                }
                $booking->items()->delete();
                $booking->delete();
                $customer->forceDelete();
            }
            MarketplaceActivityEvent::query()->where('actor_id', $owner->id)->delete();
            $profile->availabilities()->delete();
            $space->forceDelete();
            $category->forceDelete();
            $profile->forceDelete();
            $owner->forceDelete();
        }
    }

    private function verifyDatabase(Connection $db): void
    {
        $server = $db->selectOne('SELECT VERSION() version, DATABASE() schema_name, @@port port, @@server_uuid uuid, CURRENT_USER() account, CURRENT_ROLE() active_role');
        $this->assertTrue(app()->environment('testing'));
        $this->assertSame('mysql', $db->getDriverName());
        $this->assertSame('127.0.0.1', $db->getConfig('host'));
        $this->assertSame('marketplace_app_provider_test', $server->schema_name);
        $this->assertSame(33319, (int) $server->port);
        $this->assertSame('8.0.46', $server->version);
        $this->assertSame(getenv('CONCURRENCY_TEST_DB_SERVER_UUID'), $server->uuid);
        $this->assertStringStartsWith($db->getConfig('username').'@', $server->account);
        $this->assertSame('NONE', $server->active_role);
    }

    private function race(Connection $db, ProviderProfile $profile, array $workers): array
    {
        $sessions = [];
        $db->beginTransaction();
        try {
            ProviderProfile::query()->lockForUpdate()->findOrFail($profile->id);
            foreach ($workers as $worker) {
                $worker->start();
                $output = '';
                $this->assertTrue($worker->waitUntil(function ($type, $chunk) use (&$output): bool {
                    $output .= $chunk;

                    return preg_match('/READY=(\d+)\R/', $output) === 1;
                }), $output);
                preg_match('/READY=(\d+)/', $output, $match);
                $sessions[] = (int) $match[1];
            }
            $this->assertCount(2, array_unique($sessions));

            $deadline = microtime(true) + 5;
            do {
                $waiting = array_filter($db->select('SHOW FULL PROCESSLIST'), fn ($row) => in_array((int) $row->Id, $sessions, true)
                    && str_contains(strtolower($row->Info ?? ''), 'provider_profiles') && str_contains(strtolower($row->Info ?? ''), 'for update'));
                if (count($waiting) === 2) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
            $this->assertCount(2, $waiting);
            $db->commit();

            return array_map(function (Process $worker): int {
                $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
                $this->assertMatchesRegularExpression('/RESULT=\d+/', $worker->getOutput());
                preg_match('/RESULT=(\d+)/', $worker->getOutput(), $match);

                return (int) $match[1];
            }, $workers);
        } finally {
            if ($db->transactionLevel() !== 0) {
                $db->rollBack();
            }
            foreach ($workers as $worker) {
                if ($worker->isRunning()) {
                    $worker->stop(1);
                }
            }
        }
    }

    private function worker(int $actor, string $uri, array $fields = []): Process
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
            $actor = App\Models\User::findOrFail($actorId);
            $request = Illuminate\Http\Request::create($uri, 'POST', json_decode(base64_decode($fields), true, flags: JSON_THROW_ON_ERROR),
                server: ['HTTP_ACCEPT' => 'application/json']);
            $app->instance('request', $request);
            Illuminate\Support\Facades\Auth::guard('web')->setUser($actor);
            echo 'READY='.$server->id.PHP_EOL;
            flush();
            echo 'RESULT='.$kernel->handle($request)->getStatusCode().PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', (string) $actor, $uri, base64_encode(json_encode($fields, JSON_THROW_ON_ERROR))], base_path(), timeout: 15);
    }
}
