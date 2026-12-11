<?php

namespace Tests\Feature\Customer;

use App\Models\Booking;
use App\Models\BookingItem;
use App\Models\MarketplaceActivityEvent;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class CustomerBookingCompletionConcurrencyTest extends TestCase
{
    public function test_completion_rechecks_committed_reservations_and_audits_only_once(): void
    {
        [$customer, $provider, $booking] = CustomerBookingAccessTest::reservation();
        $profile = $booking->providerProfile;
        try {
            $booking->forceFill(['starts_at' => now()->subHours(2), 'ends_at' => now()->subHour()])->saveOrFail();
            $item = $booking->items()->forceCreate([
                'item_role' => 'primary', 'title_snapshot' => 'Synthetic reservation', 'quantity' => 1,
                'unit_price' => '10.000', 'pricing_unit_snapshot' => 'fixed', 'line_total_amount' => '10.000',
                'starts_at' => $booking->starts_at, 'ends_at' => $booking->ends_at,
            ]);
            $booking->deliveries()->forceCreate([
                'title' => 'Approved final fixture', 'delivery_type' => 'final', 'source_type' => 'external_link',
                'file_reference' => 'https://example.test/final', 'delivered_at' => now()->subHour(),
                'delivered_by_user_id' => $provider->id, 'review_state' => 'approved',
            ]);

            $this->assertSame([409, 409], $this->race($booking, function () use ($item): void {
                BookingItem::query()->lockForUpdate()->findOrFail($item->id)->forceFill(['ends_at' => now()->addHour()])->saveOrFail();
            }));
            $this->assertSame('confirmed', $booking->fresh()->status);
            $item->refresh()->forceFill(['ends_at' => $booking->ends_at])->saveOrFail();

            $this->assertSame([200, 200], $this->race($booking, static function (): void {}));
            $this->assertSame('completed', $booking->fresh()->status);
            $this->assertSame(1, MarketplaceActivityEvent::query()->where('event_type', 'customer.booking.complete')
                ->where('actor_id', $customer->id)->where('subject_id', $booking->id)->count());
        } finally {
            MarketplaceActivityEvent::query()->where('actor_id', $customer->id)->where('subject_id', $booking->id)->delete();
            $booking->deliveries()->delete();
            $booking->items()->delete();
            $booking->delete();
            $profile->forceDelete();
            $provider->forceDelete();
            $customer->forceDelete();
        }
    }

    private function race(Booking $booking, callable $whileLocked): array
    {
        $workers = [$this->worker($booking), $this->worker($booking)];
        $sessions = [];
        try {
            DB::transaction(function () use ($booking, $workers, $whileLocked, &$sessions): void {
                Booking::query()->lockForUpdate()->findOrFail($booking->id);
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
                $this->assertCount(2, array_unique($sessions));
                $deadline = microtime(true) + 5;
                do {
                    $waiting = array_filter(DB::select('SHOW FULL PROCESSLIST'), function (object $row) use ($sessions): bool {
                        $statement = strtolower($row->Info ?? '');

                        return in_array((int) $row->Id, $sessions, true) && str_contains($statement, 'for update')
                            && (str_contains($statement, 'bookings') || str_contains($statement, 'users'));
                    });
                    if (count($waiting) === 2) {
                        break;
                    }
                    usleep(20000);
                } while (microtime(true) < $deadline);

                $this->assertCount(2, $waiting);
                $whileLocked();
            });

            return array_map(function (Process $worker): int {
                $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
                $this->assertMatchesRegularExpression('/RESULT=\d+/', $worker->getOutput());
                preg_match('/RESULT=(\d+)/', $worker->getOutput(), $match);

                return (int) $match[1];
            }, $workers);
        } finally {
            foreach ($workers as $worker) {
                if ($worker->isRunning()) {
                    $worker->stop(1);
                }
            }
        }
    }

    private function worker(Booking $booking): Process
    {
        $code = <<<'PHP'
            require 'vendor/autoload.php';
            $app = (new class('preflight') extends Tests\TestCase {})->createApplication();
            [, $actor, $booking] = $argv;
            $request = Illuminate\Http\Request::create('/api/customer/bookings/'.$booking.'/complete', 'POST',
                server: ['HTTP_ACCEPT' => 'application/json']);
            $app->instance('request', $request);
            Illuminate\Support\Facades\Auth::guard('web')->setUser(App\Models\User::findOrFail($actor));
            echo 'READY='.$app['db']->connection()->selectOne('SELECT CONNECTION_ID() AS id')->id.PHP_EOL;
            flush();
            echo 'RESULT='.$app->make(Illuminate\Contracts\Http\Kernel::class)->handle($request)->getStatusCode().PHP_EOL;
            PHP;

        return new Process([PHP_BINARY, '-r', $code, '--', (string) $booking->customer_id, (string) $booking->id], base_path(), timeout: 15);
    }
}
