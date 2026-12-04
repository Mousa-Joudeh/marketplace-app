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
