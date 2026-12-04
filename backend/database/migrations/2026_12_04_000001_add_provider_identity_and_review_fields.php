<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('provider_profiles', function (Blueprint $table): void {
            $table->enum('provider_type', ['individual', 'business'])->nullable();
            $table->string('legal_name')->nullable();
            $table->string('business_legal_name')->nullable();
            $table->string('business_registration_number', 100)->nullable();
            $table->text('verification_documents')->nullable();
            $table->unsignedInteger('application_revision')->default(0);
            $table->dateTime('submitted_at', 6)->nullable();
            $table->dateTime('reviewed_at', 6)->nullable();
        });

        Schema::table('marketplace_activity_events', function (Blueprint $table): void {
            $table->text('provider_review_context')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('marketplace_activity_events', function (Blueprint $table): void {
            $table->dropColumn('provider_review_context');
        });

        Schema::table('provider_profiles', function (Blueprint $table): void {
            $table->dropColumn([
                'provider_type',
                'legal_name',
                'business_legal_name',
                'business_registration_number',
                'verification_documents',
                'application_revision',
                'submitted_at',
                'reviewed_at',
            ]);
        });
    }
};
