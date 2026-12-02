<?php

namespace App\Services\Admin;

use App\Models\MarketplaceActivityEvent;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use LogicException;

final class RecordMarketplaceActivity
{
    private const STATES = ['active', 'inactive', 'suspended', 'pending', 'approved', 'rejected', 'draft', 'published', 'hidden'];

    public function record(string $eventType, string $subjectType, Model $subject, int|string $actorId, ?string $from = null, ?string $to = null): void
    {
        $definition = MarketplaceActivityEvent::TYPES[$eventType] ?? null;
        $connection = $subject->getConnection();
        if ($definition === null || ! in_array($subjectType, $definition[1], true) || $connection->transactionLevel() === 0) {
            throw new LogicException('Activity must be recorded for a supported subject inside its transaction.');
        }

        $subjectId = $subject->getRawOriginal('id');
        $metadata = [];
        if ($from !== null && $to !== null) {
            $metadata = ['from' => $this->state($from), 'to' => $this->state($to)];
        }

        $event = (new MarketplaceActivityEvent)->setConnection($connection->getName())->forceFill([
            'event_type' => $eventType,
            'actor_id' => $actorId,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'occurred_at' => CarbonImmutable::now('UTC')->format('Y-m-d H:i:s.u'),
            'metadata' => $metadata,
            'creation_key' => $definition[3] ? "{$eventType}:{$subjectType}:{$subjectId}" : null,
        ]);
        if (! $event->save()) {
            throw new LogicException('The marketplace activity event could not be persisted.');
        }
    }

    private function state(string $state): string
    {
        return in_array($state, self::STATES, true) ? $state : 'unknown';
    }
}
