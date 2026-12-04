<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class DatabaseSession extends Model
{
    protected $keyType = 'string';

    public $incrementing = false;

    public $timestamps = false;

    protected $hidden = ['id', 'user_id', 'ip_address', 'user_agent', 'payload'];

    protected function casts(): array
    {
        return ['last_activity' => 'integer'];
    }
}
