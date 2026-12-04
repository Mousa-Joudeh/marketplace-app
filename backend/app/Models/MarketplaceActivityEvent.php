<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MarketplaceActivityEvent extends Model
{
    public const PRIVATE_EVIDENCE_ACCESS = 'provider.evidence_accessed';

    public const TYPES = [
        'user.registered' => ['accounts', ['users'], false, true],
        'account.suspended' => ['accounts', ['users'], true, false],
        'account.reactivated' => ['accounts', ['users'], true, false],
        'provider.approved' => ['providers', ['providers'], true, false],
        'provider.rejected' => ['providers', ['providers'], true, false],
        'catalog.published' => ['catalog', ['spaces', 'services', 'packages'], true, false],
        'catalog.hidden' => ['catalog', ['spaces', 'services', 'packages'], true, false],
        'category.created' => ['catalog', ['categories'], true, true],
        'category.status_changed' => ['catalog', ['categories'], true, false],
        'category.deleted' => ['catalog', ['categories'], true, false],
        'review.status_changed' => ['reviews', ['reviews'], true, false],
    ];

    public const COVERAGE = [
        'state' => 'captured_only',
        'historical_coverage' => 'unavailable',
    ];

    public $timestamps = false;

    protected $keyType = 'string';

    protected $hidden = ['creation_key', 'provider_review_context'];

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'provider_review_context' => 'encrypted:array',
        ];
    }

    public static function auditedTypes(): array
    {
        return array_keys(array_filter(self::TYPES, fn (array $type): bool => $type[2]));
    }
}
