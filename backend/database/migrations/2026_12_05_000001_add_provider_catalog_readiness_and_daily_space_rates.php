<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('spaces', function (Blueprint $table): void {
            $table->decimal('hourly_rate', 12, 3)->nullable()->change();
            $table->decimal('daily_rate', 12, 3)->nullable();
            $table->boolean('provider_managed')->default(false);
        });

        foreach (['services', 'packages'] as $listingTable) {
            Schema::table($listingTable, function (Blueprint $table): void {
                $table->boolean('provider_managed')->default(false);
            });
        }
    }

    public function down(): void
    {
        if (DB::table('spaces')->whereNull('hourly_rate')->exists()) {
            throw new RuntimeException('Resolve daily-only Spaces before rolling back the catalog migration.');
        }

        foreach (['services', 'packages'] as $listingTable) {
            Schema::table($listingTable, function (Blueprint $table): void {
                $table->dropColumn('provider_managed');
            });
        }

        Schema::table('spaces', function (Blueprint $table): void {
            $table->decimal('hourly_rate', 12, 3)->nullable(false)->change();
            $table->dropColumn(['daily_rate', 'provider_managed']);
        });
    }
};
