<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // All added fields are nullable. Existing subscriptions and invocations retain their original attribution.
        Schema::table('ai_subscriptions', function (Blueprint $table): void {
            $table->string('provisioning_key', 64)->nullable();
            $table->unique(['user_id', 'provisioning_key'], 'ai_subscription_provisioning');
        });
        Schema::table('ai_sessions', function (Blueprint $table): void {
            $table->uuid('invocation_key')->nullable();
            $table->foreignId('conversation_root_id')->nullable();
            $table->unsignedInteger('turn_index')->nullable();
            $table->unsignedTinyInteger('feedback_rating')->nullable();
            $table->string('feedback_text', 1000)->nullable();
            $table->dateTime('feedback_at')->nullable();
            $table->decimal('cost_amount', 14, 6)->nullable();
            $table->char('cost_currency', 3)->nullable();
            $table->unique(['user_id', 'invocation_key'], 'ai_invocation_key');
            $table->unique(['user_id', 'conversation_root_id', 'turn_index'], 'ai_conversation_turn');
            $table->foreign(['user_id', 'conversation_root_id'], 'ai_conversation_owner')
                ->references(['user_id', 'id'])->on('ai_sessions');
        });
    }

    public function down(): void
    {
        Schema::table('ai_sessions', function (Blueprint $table): void {
            $table->dropForeign('ai_conversation_owner');
            $table->dropUnique('ai_conversation_turn');
            $table->dropUnique('ai_invocation_key');
            $table->dropColumn(['invocation_key', 'conversation_root_id', 'turn_index',
                'feedback_rating', 'feedback_text', 'feedback_at', 'cost_amount', 'cost_currency']);
        });
        Schema::table('ai_subscriptions', function (Blueprint $table): void {
            $table->dropUnique('ai_subscription_provisioning');
            $table->dropColumn('provisioning_key');
        });
    }
};
