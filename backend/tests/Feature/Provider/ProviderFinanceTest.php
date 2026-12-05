<?php

namespace Tests\Feature\Provider;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ProviderFinanceTest extends TestCase
{
    use DatabaseTransactions;

    public function test_report_matches_csv_and_excludes_foreign_unconfirmed_and_payment_records(): void
    {
        [$owner, $profile] = ProviderCatalogTest::provider();
        [, $foreign] = ProviderCatalogTest::provider();
        $category = ProviderCatalogTest::category();
        $space = ProviderCatalogTest::space($profile, $category);
        $foreignSpace = ProviderCatalogTest::space($foreign, $category);
        $create = fn ($provider, $item, $status) => ProviderAvailabilityTest::booking(
            $provider, $status, '2090-01-02 06:00:00', '2090-01-02 07:00:00', ['space_id' => $item->id],
        );
        $left = $create($profile, $space, 'confirmed');
        $left->forceFill(['confirmed_at' => '2026-01-01 21:00:00', 'total_amount' => '10.125', 'reference' => '=2+2'])->saveOrFail();
        $left->payments()->forceCreate([
            'method' => 'stripe', 'status' => 'paid', 'amount' => '99.999', 'currency' => 'JOD', 'transaction_type' => 'charge',
            'reference' => (string) Str::ulid(), 'idempotency_key' => (string) Str::uuid(), 'paid_at' => '2026-01-02 02:00:00',
        ]);
        $create($profile, $space, 'completed')->forceFill(['confirmed_at' => '2026-01-02 20:59:59', 'total_amount' => '5.006'])->saveOrFail();
        $create($profile, $space, 'confirmed')->forceFill(['confirmed_at' => '2026-01-02 21:00:00'])->saveOrFail();
        $create($profile, $space, 'pending')->forceFill(['confirmed_at' => '2026-01-02 02:00:00'])->saveOrFail();
        $create($foreign, $foreignSpace, 'confirmed')->forceFill(['confirmed_at' => '2026-01-02 02:00:00'])->saveOrFail();
        $range = '?from=2026-01-02&until=2026-01-02';

        $this->actingAs($owner, 'web')->getJson('/api/provider/finance/summary'.$range)->assertOk()
            ->assertJsonPath('data.booking_count', 2)->assertJsonPath('data.booking_value', '15.131')
            ->assertJsonPath('data.settlement_status', 'unavailable')->assertJsonMissingPath('data.settled_revenue');
        $csv = $this->get('/api/provider/finance/export'.$range)->assertDownload('finance-booking-value.csv')->streamedContent();
        $rows = array_map(fn ($line) => str_getcsv($line, escape: ''), explode("\n", trim($csv)));
        $this->assertCount(3, $rows);
        $this->assertSame("'=2+2", $rows[1][0]);
        $this->assertSame(['10.125', '5.006'], array_column(array_slice($rows, 1), 4));
        $this->getJson('/api/provider/finance/summary?from=2026-01-04&until=2026-01-04')->assertOk()->assertJsonPath('data.booking_value', '0.000');
        $this->getJson('/api/provider/finance/export'.$range.'&format=xlsx')->assertUnprocessable();
        $this->getJson('/api/provider/finance/summary?from=2026-01-01&until=2027-01-02')->assertUnprocessable();
    }
}
