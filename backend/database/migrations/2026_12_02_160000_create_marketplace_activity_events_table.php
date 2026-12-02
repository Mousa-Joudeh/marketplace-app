<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('marketplace_activity_events', function (Blueprint $table): void {
            $table->id();
            $table->string('event_type', 64);
            $table->unsignedBigInteger('actor_id');
            $table->string('subject_type', 32);
            $table->unsignedBigInteger('subject_id');
            $table->dateTime('occurred_at', 6);
            $table->json('metadata');
            $table->string('creation_key', 96)->nullable()->unique();

            $table->index(['occurred_at', 'id'], 'activity_time');
            $table->index(['event_type', 'occurred_at', 'id'], 'activity_type_time');
            $table->index(['subject_type', 'subject_id', 'occurred_at', 'id'], 'activity_subject_time');
            $table->index(['actor_id', 'occurred_at', 'id'], 'activity_actor_time');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('marketplace_activity_events');
    }
};
