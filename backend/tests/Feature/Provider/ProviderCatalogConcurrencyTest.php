<?php

namespace Tests\Feature\Provider;

use App\Models\Category;
use App\Models\ProviderProfile;
use App\Models\Space;
use App\Models\User;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class ProviderCatalogConcurrencyTest extends TestCase
{
    public function test_two_uploads_at_nine_images_cannot_exceed_the_cap(): void
    {
        $this->withFixture(function (User $owner, ProviderProfile $profile, Space $space, Connection $db, string $directory): void {
            $space->catalogImages()->createMany(array_fill(0, 9, ['storage_key' => 'synthetic-reference.png', 'sort_order' => 0]));
            $results = $this->race($db, $profile, [
                $this->worker('upload', $owner->id, $space->id, 0, $directory),
                $this->worker('upload', $owner->id, $space->id, 0, $directory),
            ]);
            sort($results);
            $this->assertSame([201, 409], $results);
            $this->assertSame(10, $space->catalogImages()->count());
            $this->assertCount(1, Storage::disk('provider-catalog')->allFiles());
        });
    }

    public function test_admin_publication_racing_the_last_image_removal_always_leaves_a_draft(): void
    {
        $this->withFixture(function (User $owner, ProviderProfile $profile, Space $space, Connection $db, string $directory): void {
            $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
            try {
                $image = $space->catalogImages()->create(['storage_key' => 'synthetic-reference.png', 'sort_order' => 0]);
                [$publication, $removal] = $this->race($db, $profile, [
                    $this->worker('publish', $admin->id, $space->id, 0, $directory),
                    $this->worker('remove', $owner->id, $space->id, $image->id, $directory),
                ]);
                $this->assertContains($publication, [200, 409]);
                $this->assertSame(204, $removal);
                $this->assertSame('draft', $space->fresh()->status);
                $this->assertSame(0, $space->catalogImages()->count());
            } finally {
                $db->table('marketplace_activity_events')->where('actor_id', $admin->id)->delete();
                $admin->forceDelete();
            }
        });
    }

    public function test_schedule_edit_cannot_race_a_reservation_through_an_empty_conflict_range(): void
    {
        $this->withFixture(function (User $owner, ProviderProfile $profile, Space $space, Connection $db, string $directory): void {
            $profile->availabilities()->create([
                'kind' => 'weekly_open', 'day_of_week' => 1, 'start_time' => '09:00', 'end_time' => '11:00',
            ]);
            $booking = ProviderAvailabilityTest::booking($profile, 'pending', '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $space->id]);
            $customer = $booking->customer;
            try {
                [$confirmation, $blocked] = $this->race($db, $profile, [
                    $this->worker('confirm', $owner->id, $space->id, $booking->id, $directory),
                    $this->worker('block', $owner->id, $space->id, 0, $directory),
                ]);
                $this->assertContains([$confirmation, $blocked], [[200, 409], [409, 201]]);
                $this->assertSame($confirmation === 200 ? 'confirmed' : 'pending', $booking->fresh()->status);
            } finally {
                $booking->items()->delete();
                $booking->delete();
                $customer->forceDelete();
            }
        });
    }

    private function withFixture(callable $test): void
    {
        // The parent command verifies the scope and grants before starting PHPUnit.
        $db = DB::connection();
        $this->assertSame('marketplace_app_provider_test', $db->getDatabaseName());
        $this->assertSame(33319, (int) $db->getConfig('port'));
        [$owner, $profile] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $space = ProviderCatalogTest::space($profile, $category);
        $space->forceFill(['provider_managed' => true])->saveOrFail();
        $directory = storage_path('framework/testing/m2-'.Str::ulid());
        config(['filesystems.disks.provider-catalog.root' => $directory]);
        Storage::purge('provider-catalog');

        try {
            $test($owner, $profile, $space, $db, $directory);
        } finally {
            $space->catalogImages()->withTrashed()->forceDelete();
            $profile->availabilities()->delete();
            $db->table('marketplace_activity_events')->where('actor_id', $owner->id)->delete();
            $space->forceDelete();
            Category::withTrashed()->findOrFail($category->id)->forceDelete();
            $profile->forceDelete();
            $owner->forceDelete();

            $disk = Storage::disk('provider-catalog');
            $disk->delete($disk->allFiles());
            $directories = $disk->allDirectories();
            rsort($directories, SORT_STRING);
            foreach ($directories as $relative) {
                rmdir($disk->path($relative));
            }
            rmdir($directory);
        }
    }

    private function race(Connection $db, ProviderProfile $profile, array $workers): array
    {
        $ids = [];
        $results = [];
        $db->beginTransaction();
        try {
            $db->table('provider_profiles')->where('id', $profile->id)->lockForUpdate()->first();
            foreach ($workers as $worker) {
                $worker->start();
                $output = '';
                $this->assertTrue($worker->waitUntil(function ($type, $chunk) use (&$output): bool {
                    $output .= $chunk;

                    return preg_match('/READY=(\d+)\R/', $output) === 1;
                }), $output);
                preg_match('/READY=(\d+)/', $output, $match);
                $ids[] = (int) $match[1];
            }
            $this->assertCount(2, array_unique($ids));

            $deadline = microtime(true) + 5;
            do {
                $waiting = array_filter($db->select('SHOW FULL PROCESSLIST'), fn ($row) => in_array((int) $row->Id, $ids, true)
                    && str_contains(strtolower($row->Info ?? ''), 'provider_profiles') && str_contains(strtolower($row->Info ?? ''), 'for update'));
                if (count($waiting) === 2) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);

            $this->assertCount(2, $waiting);
            $db->commit();
            foreach ($workers as $worker) {
                $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
                $this->assertMatchesRegularExpression('/RESULT=\d+/', $worker->getOutput());
                preg_match('/RESULT=(\d+)/', $worker->getOutput(), $match);
                $results[] = (int) $match[1];
            }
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

        return $results;
    }

    private function worker(string $operation, int $actor, int $space, int $target, string $directory): Process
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
            [, $operation, $actorId, $spaceId, $targetId, $directory] = $argv;
            config(['filesystems.disks.provider-catalog.root' => $directory]);
            $actor = App\Models\User::findOrFail($actorId);
            $path = '/api/provider/catalog/spaces/'.$spaceId.'/images';
            [$uri, $method, $fields, $files] = match ($operation) {
                'upload' => [$path, 'POST', [], ['file' => Illuminate\Http\UploadedFile::fake()->image('race.png', 4, 4)]],
                'publish' => ['/api/admin/catalog/spaces/'.$spaceId.'/status', 'PATCH', ['status' => 'published'], []],
                'remove' => [$path.'/'.$targetId, 'DELETE', [], []],
                'block' => ['/api/provider/availability', 'POST', [
                    'kind' => 'blocked', 'starts_at' => '2090-01-02T09:00:00+03:00', 'ends_at' => '2090-01-02T10:00:00+03:00',
                ], []],
                default => ['', '', [], []],
            };
            echo 'READY='.$server->id.PHP_EOL;
            flush();
            if ($operation === 'confirm') {
                // Exercise M3's locking contract without adding a booking transition API to M2.
                try {
                    App\Services\Provider\ProviderCatalog::transaction($actor, function ($profile) use ($app, $spaceId, $targetId): void {
                        $booking = $profile->bookings()->lockForUpdate()->findOrFail($targetId);
                        $app->make(App\Services\Provider\ProviderScheduling::class)->assertAvailable(
                            $profile, 'spaces', (int) $spaceId, $booking->starts_at->toImmutable(), $booking->ends_at->toImmutable(),
                        );
                        $booking->forceFill(['status' => 'confirmed'])->saveOrFail();
                    });
                    $status = 200;
                } catch (Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $exception) {
                    $status = $exception->getStatusCode();
                }
            } else {
                $request = Illuminate\Http\Request::create($uri, $method, $fields, files: $files, server: ['HTTP_ACCEPT' => 'application/json']);
                $app->instance('request', $request);
                Illuminate\Support\Facades\Auth::guard('web')->setUser($actor);
                $status = $kernel->handle($request)->getStatusCode();
            }
            echo 'RESULT='.$status.PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', $operation, (string) $actor, (string) $space, (string) $target, $directory], base_path(), timeout: 15);
    }
}
