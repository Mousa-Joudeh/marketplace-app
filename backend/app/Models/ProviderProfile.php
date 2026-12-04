<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class ProviderProfile extends Model
{
    use SoftDeletes;

    public const DOCUMENT_TYPES = ['identity', 'business_registration', 'business_authorization'];

    public const AUTHORITY_BASES = ['named_in_registration', 'separate_authorization'];

    protected $hidden = [
        'legal_name',
        'business_legal_name',
        'business_registration_number',
        'verification_documents',
    ];

    protected $fillable = [
        'display_name',
        'slug',
        'city',
        'tagline',
        'bio',
        'district',
        'public_address',
        'latitude',
        'longitude',
        'logo_path',
        'cover_path',
        'instagram_url',
    ];

    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:6',
            'longitude' => 'decimal:6',
            'verification_documents' => 'encrypted:array',
            'application_revision' => 'integer',
            'submitted_at' => 'immutable_datetime',
            'reviewed_at' => 'immutable_datetime',
        ];
    }

    protected function submittedAt(): Attribute
    {
        return Attribute::set(fn ($value) => $this->formatApplicationTimestamp($value));
    }

    protected function reviewedAt(): Attribute
    {
        return Attribute::set(fn ($value) => $this->formatApplicationTimestamp($value));
    }

    private function formatApplicationTimestamp(mixed $value): ?string
    {
        return $value === null ? null : $this->asDateTime($value)->utc()->format('Y-m-d H:i:s.u');
    }

    public function applicationIsEditable(): bool
    {
        return in_array($this->approval_status, ['draft', 'rejected'], true);
    }

    public static function lockEditableApplication(User $owner): self
    {
        $profile = $owner->providerProfile()->lockForUpdate()->firstOrFail();
        $account = $profile->user()->sharedLock()->first();
        abort_unless($account?->can('updateApplication', $profile), 403);
        abort_unless($profile->applicationIsEditable(), 409, 'This application is locked.');

        return $profile->setRelation('user', $account);
    }

    public function requiredDocuments(): array
    {
        $slots = ['identity'];
        if ($this->provider_type === 'business') {
            $slots[] = 'business_registration';
            if ($this->businessAuthorityBasis() === 'separate_authorization') {
                $slots[] = 'business_authorization';
            }
        }

        return $slots;
    }

    public function missingApplicationFields(): array
    {
        $fields = ['provider_type' => $this->provider_type, 'legal_name' => $this->legal_name];
        if ($this->provider_type === 'business') {
            $fields += [
                'business_legal_name' => $this->business_legal_name,
                'business_registration_number' => $this->business_registration_number,
                'business_authority_basis' => $this->businessAuthorityBasis(),
            ];
        }

        return array_keys(array_filter($fields, fn ($value) => ! is_string($value) || trim($value) === ''));
    }

    public function businessAuthorityBasis(): ?string
    {
        return $this->verification_documents['authority_basis'] ?? null;
    }

    public function evidenceFiles(): array
    {
        return $this->verification_documents['documents'] ?? [];
    }

    public function setApplicationEvidence(?string $basis, array $files): void
    {
        $this->verification_documents = $basis === null && $files === []
            ? null
            : ['authority_basis' => $basis, 'documents' => $files];
    }

    public function applicationDecisionReason(): ?string
    {
        if (! in_array($this->approval_status, ['approved', 'rejected'], true)) {
            return null;
        }

        $event = MarketplaceActivityEvent::query()->where('subject_type', 'providers')
            ->where('subject_id', $this->id)
            ->where('event_type', 'provider.'.$this->approval_status)
            ->orderByDesc('occurred_at')->orderByDesc('id')->first(['provider_review_context']);
        $context = $event?->provider_review_context;

        return ($context['revision'] ?? null) === $this->application_revision ? ($context['reason'] ?? null) : null;
    }

    #[Scope]
    protected function pendingApproval(Builder $query): void
    {
        $query->where('provider_profiles.approval_status', 'pending');
    }

    #[Scope]
    protected function operational(Builder $query): void
    {
        $query->where('provider_profiles.approval_status', 'approved')
            ->whereHas('user', fn (Builder $user) => $user->where('role', 'provider')->where('status', 'active'))
            ->where(function (Builder $profile): void {
                $profile->whereHas('user', fn (Builder $user) => $user->whereNotNull('email_verified_at'))
                    ->orWhere(fn (Builder $legacy) => $legacy->whereNull('provider_type')->whereNull('reviewed_at'));
            });
    }

    public function isOperationalFor(?User $account): bool
    {
        return $this->approval_status === 'approved'
            && $account !== null
            && $account->id === $this->user_id
            && $account->role === 'provider'
            && $account->status === 'active'
            && ($account->hasVerifiedEmail() || ($this->provider_type === null && $this->reviewed_at === null));
    }

    public static function lockOperationalFor(User $owner): self
    {
        $profile = $owner->providerProfile()->lockForUpdate()->firstOrFail();
        $account = $profile->user()->sharedLock()->first();
        abort_unless($profile->isOperationalFor($account), 403, 'An eligible approved Provider account is required.');

        return $profile;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function spaces(): HasMany
    {
        return $this->hasMany(Space::class);
    }

    public function services(): HasMany
    {
        return $this->hasMany(Service::class);
    }

    public function packages(): HasMany
    {
        return $this->hasMany(Package::class);
    }

    public function equipment(): HasMany
    {
        return $this->hasMany(Equipment::class);
    }

    public function portfolioItems(): HasMany
    {
        return $this->hasMany(ProviderPortfolioItem::class);
    }

    public function availabilities(): HasMany
    {
        return $this->hasMany(Availability::class);
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class);
    }

    public function pageVisits(): HasMany
    {
        return $this->hasMany(PageVisit::class);
    }
}
