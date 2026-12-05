<?php

namespace App\Services\Admin;

use App\Models\MarketplaceActivityEvent;
use App\Models\ProviderProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use LogicException;

final class RecordMarketplaceActivity
{
    private const STATES = ['active', 'inactive', 'suspended', 'pending', 'approved', 'rejected', 'draft', 'published', 'hidden'];

    public function record(string $eventType, string $subjectType, Model $subject, int|string $actorId, ?string $from = null, ?string $to = null): void
    {
        $definition = MarketplaceActivityEvent::TYPES[$eventType] ?? null;
        if ($definition === null || ! in_array($subjectType, $definition[1], true)) {
            throw new LogicException('Activity must be recorded for a supported subject inside its transaction.');
        }

        $metadata = $from !== null && $to !== null ? ['from' => $this->state($from), 'to' => $this->state($to)] : [];
        $this->persist($eventType, $subjectType, $subject, $actorId, $metadata, $definition[3]);
    }

    public function recordProviderOperation(string $operation, Model $subject, int $actorId): void
    {
        $allowed = match ($subject->getTable()) {
            'spaces', 'services', 'packages', 'equipment' => ['catalog.created', 'catalog.updated', 'catalog.demoted', 'catalog.archived'],
            'catalog_images' => ['catalog.image_accessed'],
            'availabilities' => ['availability.created', 'availability.updated', 'availability.removed'],
            default => [],
        };
        if (! in_array($operation, $allowed, true)) {
            throw new LogicException('Unsupported Provider catalog or scheduling activity.');
        }

        $this->persist('provider.'.$operation, $subject->getTable(), $subject, $actorId, [], false);
    }

    public function recordProviderDecision(ProviderProfile $profile, int $actorId, string $status, string $reason): void
    {
        if (! in_array($status, ['approved', 'rejected'], true)) {
            throw new LogicException('Invalid Provider decision.');
        }

        $digests = array_map(fn (array $file) => $file['sha256'], $profile->evidenceFiles());
        $this->persist('provider.'.$status, 'providers', $profile, $actorId, ['from' => 'pending', 'to' => $status], false, [
            'revision' => $profile->application_revision,
            'reason' => $reason,
            'evidence' => $digests,
        ]);
    }

    public function recordEvidenceAccess(ProviderProfile $profile, int $actorId, string $slot): void
    {
        $this->persist(MarketplaceActivityEvent::PRIVATE_EVIDENCE_ACCESS, 'providers', $profile, $actorId, [], false, [
            'revision' => $profile->application_revision,
            'slot' => $slot,
        ]);
    }

    private function persist(
        string $eventType,
        string $subjectType,
        Model $subject,
        int|string $actorId,
        array $metadata,
        bool $creation,
        ?array $privateContext = null,
    ): void {
        $connection = $subject->getConnection();
        if ($connection->transactionLevel() === 0) {
            throw new LogicException('Activity must be recorded for a supported subject inside its transaction.');
        }

        $subjectId = $subject->getRawOriginal('id');
        $event = (new MarketplaceActivityEvent)->setConnection($connection->getName())->forceFill([
            'event_type' => $eventType,
            'actor_id' => $actorId,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'occurred_at' => CarbonImmutable::now('UTC')->format('Y-m-d H:i:s.u'),
            'metadata' => $metadata,
            'creation_key' => $creation ? "{$eventType}:{$subjectType}:{$subjectId}" : null,
            'provider_review_context' => $privateContext,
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
