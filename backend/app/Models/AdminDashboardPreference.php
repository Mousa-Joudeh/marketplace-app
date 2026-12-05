<?php

namespace App\Models;

use App\Services\Admin\DashboardPreferenceOptions;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdminDashboardPreference extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['kpi_ids', 'chart_widget_ids', 'quick_action_ids', 'featured_kpi_id'];

    protected static function booted(): void
    {
        static::saving(function (self $preference): void {
            $featured = $preference->featured_kpi_id;
            if ($featured !== null && (
                ! in_array($featured, $preference->kpi_ids ?? [], true)
                || ! in_array($featured, app(DashboardPreferenceOptions::class)->eligibleFeaturedKpiIds(), true)
            )) {
                $preference->featured_kpi_id = null;
            }
        });
    }

    protected function casts(): array
    {
        return [
            'kpi_ids' => 'array',
            'chart_widget_ids' => 'array',
            'quick_action_ids' => 'array',
            'revision' => 'integer',
            'schema_version' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
