<?php

namespace App\Services\Provider;

use App\Models\MarketplaceActivityEvent;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use LogicException;

final class ProviderBookingActivity
{
    public function record(string $event, Model $subject, int $actor): void
    {
        if ($subject->getConnection()->transactionLevel() === 0) {
            throw new LogicException('Provider booking activity requires a transaction.');
        }

        $eventRecord = (new MarketplaceActivityEvent)->setConnection($subject->getConnectionName())->forceFill([
            'event_type' => 'provider.'.$event,
            'actor_id' => $actor,
            'subject_type' => $subject->getTable(),
            'subject_id' => $subject->getKey(),
            'occurred_at' => CarbonImmutable::now('UTC')->format('Y-m-d H:i:s.u'),
            'metadata' => [],
        ]);
        if (! $eventRecord->save()) {
            throw new LogicException('Unable to record Provider booking activity.');
        }
    }
}
