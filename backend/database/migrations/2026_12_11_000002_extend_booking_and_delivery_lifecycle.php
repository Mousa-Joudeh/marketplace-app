<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', fn (Blueprint $table) => $table->json('cancellation_request')->nullable());
        Schema::table('booking_deliveries', function (Blueprint $table): void {
            $table->enum('review_state', ['approved', 'revision_requested'])->nullable();
            $table->dateTime('review_due_at')->nullable();
            $table->dateTime('reviewed_at')->nullable();
            $table->foreignId('reviewed_by_user_id')->nullable()->constrained('users');
        });
    }

    public function down(): void
    {
        Schema::table('booking_deliveries', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('reviewed_by_user_id');
            $table->dropColumn(['review_state', 'review_due_at', 'reviewed_at']);
        });
        Schema::table('bookings', fn (Blueprint $table) => $table->dropColumn('cancellation_request'));
    }
};
