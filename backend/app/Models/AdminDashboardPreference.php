<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdminDashboardPreference extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['kpi_ids', 'chart_widget_ids', 'quick_action_ids'];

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
