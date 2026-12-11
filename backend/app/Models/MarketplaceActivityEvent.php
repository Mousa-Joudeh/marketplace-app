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

    public const CUSTOMER_AUDIT_TYPES = [
        'customer.booking.withdraw' => ['bookings', ['bookings']],
        'customer.booking.request_cancellation' => ['bookings', ['bookings']],
        'customer.booking.complete' => ['bookings', ['bookings']],
        'admin.booking.cancelled' => ['bookings', ['bookings']],
        'admin.booking.cancellation_rejected' => ['bookings', ['bookings']],
        'customer.delivery.reviewed' => ['bookings', ['bookings']],
        'customer.email.changed' => ['accounts', ['users']],
        'customer.privacy.export.requested' => ['accounts', ['users']],
        'customer.privacy.deletion.requested' => ['accounts', ['users']],
        'customer.privacy.export.accessed' => ['accounts', ['users']],
        'admin.customer_privacy.export.decided' => ['accounts', ['users']],
        'admin.customer_privacy.deletion.decided' => ['accounts', ['users']],
        'customer.project_asset.shared' => ['projects', ['project_assets']],
        'customer.project_asset.unshared' => ['projects', ['project_assets']],
        'customer.project_asset.downloaded' => ['projects', ['project_assets']],
        'provider.project_asset.downloaded' => ['projects', ['project_assets']],
        'customer.booking_message.attachment_accessed' => ['bookings', ['booking_messages']],
        'customer.booking_delivery.file_accessed' => ['bookings', ['booking_deliveries']],
        'customer.review.submitted' => ['reviews', ['reviews']],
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
        return array_keys(array_filter(self::TYPES, fn (array $type): bool => $type[2]) + self::CUSTOMER_AUDIT_TYPES);
    }
}
