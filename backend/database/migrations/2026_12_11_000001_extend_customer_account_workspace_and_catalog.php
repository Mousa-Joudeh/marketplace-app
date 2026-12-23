<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $invalidFavorites = DB::table('favorite_items')
            ->whereRaw('((space_id IS NOT NULL) + (service_id IS NOT NULL) + (package_id IS NOT NULL)) <> 1')->exists();
        $foreignBookings = DB::table('bookings')->join('projects', 'projects.id', '=', 'bookings.project_id')
            ->whereColumn('bookings.customer_id', '<>', 'projects.customer_id')->exists();
        $foreignSessions = DB::table('ai_sessions')->join('projects', 'projects.id', '=', 'ai_sessions.project_id')
            ->whereColumn('ai_sessions.user_id', '<>', 'projects.customer_id')->exists();
        if ($invalidFavorites || $foreignBookings || $foreignSessions) {
            throw new RuntimeException('Customer workspace constraints conflict with existing records. Resolve the incompatible records before migrating.');
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->string('first_name', 100)->nullable();
            $table->string('last_name', 100)->nullable();
            $table->char('locale', 2)->nullable();
            $table->json('privacy_preferences')->nullable();
            $table->json('notification_preferences')->nullable();
            $table->string('pending_email')->nullable();
            $table->char('pending_email_token_digest', 64)->nullable();
            $table->dateTime('pending_email_expires_at')->nullable();
            $table->json('privacy_requests')->nullable();
        });
        Schema::table('projects', function (Blueprint $table): void {
            $table->json('planning')->nullable();
            $table->unsignedInteger('planning_revision')->default(0);
            $table->unique(['id', 'customer_id'], 'projects_owner_key');
        });
        Schema::table('bookings', function (Blueprint $table): void {
            $table->foreign(['project_id', 'customer_id'], 'booking_project_owner')
                ->references(['id', 'customer_id'])->on('projects');
        });
        Schema::table('ai_sessions', function (Blueprint $table): void {
            $table->foreign(['project_id', 'user_id'], 'ai_project_owner')
                ->references(['id', 'customer_id'])->on('projects');
        });
        foreach (['categories', 'spaces', 'services', 'packages'] as $catalog) {
            Schema::table($catalog, fn (Blueprint $table) => $table->json('translations')->nullable());
        }
        DB::statement('ALTER TABLE favorite_items ADD CONSTRAINT favorite_one_target CHECK
            (((space_id IS NOT NULL) + (service_id IS NOT NULL) + (package_id IS NOT NULL)) = 1)');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE favorite_items DROP CONSTRAINT favorite_one_target');
        Schema::table('ai_sessions', fn (Blueprint $table) => $table->dropForeign('ai_project_owner'));
        Schema::table('bookings', fn (Blueprint $table) => $table->dropForeign('booking_project_owner'));
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropUnique('projects_owner_key');
            $table->dropColumn(['planning', 'planning_revision']);
        });
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn([
            'first_name', 'last_name', 'locale', 'privacy_preferences', 'notification_preferences',
            'pending_email', 'pending_email_token_digest', 'pending_email_expires_at', 'privacy_requests',
        ]));
        foreach (['categories', 'spaces', 'services', 'packages'] as $catalog) {
            Schema::table($catalog, fn (Blueprint $table) => $table->dropColumn('translations'));
        }
    }
};
