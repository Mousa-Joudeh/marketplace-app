<?php

namespace Tests\Feature;

use App\Actions\Admin\UpdateCatalogStatus;
use App\Models\ProviderProfile;
use App\Models\Space;
use App\Models\User;
use App\Services\Catalog\PublicCatalog;
use Carbon\CarbonImmutable;
use Database\Seeders\ShowcaseAccountsSeeder;
use Database\Seeders\ShowcaseCatalogSeeder;
use Database\Seeders\ShowcaseMediaSeeder;
use Database\Seeders\ShowcaseSeeder;
use Illuminate\Database\Eloquent\Model;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;
use RuntimeException;
use Tests\TestCase as VerifiedDatabaseTestCase;

final class ShowcaseCoreSeederTest extends TestCase
{
    public function test_core_plans_are_deterministic_and_cover_the_approved_cohorts(): void
    {
        $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
        $accounts = iterator_to_array(ShowcaseAccountsSeeder::accounts($anchor), false);
        $inventory = iterator_to_array(ShowcaseCatalogSeeder::inventory($anchor), false);

        self::assertEquals($accounts, iterator_to_array(ShowcaseAccountsSeeder::accounts($anchor), false));
        self::assertEquals($inventory, iterator_to_array(ShowcaseCatalogSeeder::inventory($anchor), false));
        self::assertCount(1231, $accounts);
        self::assertCount(1231, array_unique(array_map(fn ($row) => $row['user']['email'], $accounts)));

        $profiles = array_values(array_filter($accounts, fn ($row) => isset($row['profile'])));
        $public = array_filter($profiles, fn ($row) => $row['profile']['approval_status'] === 'approved'
            && $row['user']['status'] === 'active' && $row['user']['email_verified_at'] !== null);
        self::assertSame(['individual' => 150, 'business' => 60], array_count_values(array_map(fn ($row) => $row['profile']['provider_type'], $public)));
        foreach ([7, 30, 90] as $days) {
            self::assertNotEmpty(array_filter($public, fn ($row) => $row['profile']['created_at'] >= $anchor->subDays($days)));
        }
        self::assertSame(['draft', 'pending', 'rejected', 'approved'], array_values(array_unique(array_column(array_column(array_slice($profiles, 210), 'profile'), 'approval_status'))));
        self::assertEqualsCanonicalizing(['en', 'ar'], array_unique(array_column(array_column($accounts, 'user'), 'locale')));
        self::assertSame(['equipment' => 350, 'spaces' => 180, 'services' => 500, 'packages' => 200], array_count_values(array_column($inventory, 'type')));
        self::assertEqualsCanonicalizing(['draft', 'hidden', 'published', 'archived'], array_values(array_unique(array_column($inventory, 'desired_status'))));
        foreach ($inventory as $listing) {
            self::assertSame('draft', $listing['attributes']['status']);
        }
    }

    public function test_child_seeders_inherit_the_final_guarded_entrypoint(): void
    {
        foreach ([ShowcaseAccountsSeeder::class, ShowcaseCatalogSeeder::class] as $class) {
            $run = new ReflectionMethod($class, 'run');
            self::assertTrue($run->isFinal());
            self::assertSame(ShowcaseSeeder::class, $run->getDeclaringClass()->getName());
        }
    }

    public function test_showcase_account_rejects_unscoped_write_grants(): void
    {
        $usage = 'GRANT USAGE ON *.* TO showcase';
        $scoped = 'GRANT SELECT, INSERT, UPDATE ON `marketplace_app_showcase`.* TO showcase';
        ShowcaseSeeder::assertSchemaGrants([[$usage], [$scoped]], true, true);
        $this->expectException(RuntimeException::class);
        ShowcaseSeeder::assertSchemaGrants([[$usage], [$scoped], ['GRANT INSERT ON *.* TO showcase']], true, true);
    }

    public function test_core_fixtures_persist_and_repeat_on_the_verified_isolated_database(): void
    {
        foreach (['CONCURRENCY_TEST_DB_DATABASE', 'CONCURRENCY_TEST_DB_PORT', 'CONCURRENCY_TEST_DB_SERVER_UUID'] as $key) {
            if (! getenv($key)) {
                self::markTestSkipped('The isolated MySQL runner identity was not supplied.');
            }
        }

        // The project test bootstrap verifies the schema, server UUID, account and grants before a transaction begins.
        $harness = new class('test_fixture_bootstrap') extends VerifiedDatabaseTestCase {};
        try {
            $app = $harness->createApplication();
        } finally {
            restore_error_handler();
            restore_exception_handler();
        }
        $connection = $app['db']->connection();
        $connection->beginTransaction();
        try {
            $app['config']->set('database.connections.showcase', null);
            foreach ([new ShowcaseAccountsSeeder, new ShowcaseCatalogSeeder] as $child) {
                try {
                    $child->run();
                    self::fail('A direct child seed must reject the test database.');
                } catch (RuntimeException $error) {
                    self::assertStringContainsString('Showcase refused', $error->getMessage());
                }
            }

            // Exercise persistence on the verified test connection without exposing an unguarded CLI entrypoint.
            $anchor = CarbonImmutable::parse(ShowcaseSeeder::ANCHOR_DATE, 'UTC');
            $method = new ReflectionMethod(ShowcaseSeeder::class, 'populate');
            $persist = fn () => Model::unguarded(fn () => $method->invoke(new ShowcaseSeeder, $connection, $anchor));
            $persist();
            $eligible = ProviderProfile::on($connection->getName())->operational()->where('slug', 'like', 'showcase-provider-%');
            self::assertSame(150, (clone $eligible)->where('provider_type', 'individual')->count());
            self::assertSame(60, (clone $eligible)->where('provider_type', 'business')->count());
            $packageCount = fn () => $connection->table('packages')->where('slug', 'like', 'showcase-packages-%')->count();
            self::assertSame(200, $packageCount());
            $pivotCount = fn () => $connection->table('package_items')->join('packages', 'package_items.package_id', '=', 'packages.id')
                ->where('packages.slug', 'like', 'showcase-packages-%')->count();
            $before = $pivotCount();
            self::assertGreaterThan(200, $before);
            $persist();
            self::assertSame(200, $packageCount());
            self::assertSame($before, $pivotCount());

            $name = $connection->getName();
            $space = Space::on($name)->where('slug', 'like', 'showcase-spaces-%')
                ->whereHas('providerProfile', fn ($provider) => $provider->operational())
                ->whereHas('category', fn ($category) => $category->where('is_active', true))
                ->with('spaceEquipment.equipment')->where('status', 'draft')
                ->where('provider_managed', true)->firstOrFail();
            $addCover = function ($listing, string $type, string $identity): void {
                $key = ShowcaseMediaSeeder::storageKey($type, $listing->provider_profile_id, $identity, 0, 'publication-test');
                $listing->catalogImages()->create([
                    'storage_key' => $key, 'width_px' => 1200, 'height_px' => 800, 'sort_order' => 0, 'is_cover' => true,
                ]);
            };
            $addCover($space, 'spaces', $space->slug);
            foreach ($space->spaceEquipment as $relation) {
                $equipment = $relation->equipment;
                $addCover($equipment, 'equipment', $equipment->inventory_code);
            }
            $admin = User::on($name)->where('email', 'admin-0001@capture-showcase.invalid')->firstOrFail();
            $catalog = $app->make(PublicCatalog::class);
            $status = $app->make(UpdateCatalogStatus::class);
            $public = fn () => $catalog->eligible('spaces')->whereKey($space->id)->exists();
            self::assertFalse($public());
            $status->execute(Space::class, (string) $space->id, $admin->id, 'published', null);
            self::assertTrue($public());
            $status->execute(Space::class, (string) $space->id, $admin->id, 'hidden', 'Showcase moderation check');
            self::assertFalse($public());
        } finally {
            $connection->rollBack();
        }
    }
}
