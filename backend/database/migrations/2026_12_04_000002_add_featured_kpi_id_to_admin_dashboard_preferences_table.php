<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('admin_dashboard_preferences', function (Blueprint $table): void {
            $table->string('featured_kpi_id', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('admin_dashboard_preferences', function (Blueprint $table): void {
            $table->dropColumn('featured_kpi_id');
        });
    }
};
