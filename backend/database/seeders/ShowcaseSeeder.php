<?php

namespace Database\Seeders;

use App\Models\Booking;
use App\Models\User;
use App\Services\Catalog\PublicCatalog;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class ShowcaseSeeder extends Seeder
{
    private const CONNECTION = 'showcase';

    private const DATABASE = 'marketplace_app_showcase';

    private const ACCOUNT = 'marketplace_showcase';

    public const ANCHOR_DATE = '2026-12-13';

    final public function run(): void
    {
        $config = config('database.connections.'.self::CONNECTION);
        self::assertConfiguration($config, app()->environment());

        // Inspect the write PDO so a read replica cannot validate a different target.
        $connection = DB::connection(self::CONNECTION);
        $identity = $connection->selectOne(
            'SELECT DATABASE() AS schema_name, CURRENT_USER() AS account_name, VERSION() AS server_version, CURRENT_ROLE() AS active_role, @@partial_revokes AS literal_schemas',
            [],
            false,
        );
        self::assertServerIdentity((array) $identity);
        self::assertSchemaGrants($connection->select('SHOW GRANTS FOR CURRENT_USER', [], false),
            ($identity->active_role ?? null) === 'NONE', (bool) ($identity->literal_schemas ?? false));

        $lock = $connection->selectOne('SELECT GET_LOCK(?, 0) AS acquired', [self::DATABASE.':seed'], false);
        if ((int) ($lock->acquired ?? 0) !== 1) {
            throw new RuntimeException('Another showcase seed is already running.');
        }

        try {
            $anchor = CarbonImmutable::parse(self::ANCHOR_DATE, 'UTC');
            Model::unguarded(fn () => $connection->transaction(function () use ($connection, $anchor): void {
                if (in_array(static::class, [self::class, ShowcaseAccountsSeeder::class, ShowcaseCatalogSeeder::class], true)) {
                    $this->assertCoreCanRun($connection);
                }
                $this->populate($connection, $anchor);
            }));
        } finally {
            $connection->selectOne('SELECT RELEASE_LOCK(?) AS released', [self::DATABASE.':seed'], false);
        }
    }

    private function assertCoreCanRun(Connection $connection): void
    {
        if (collect(PublicCatalog::TYPES)->contains(fn ($model, $type) => $model::on($connection->getName())
            ->whereIn('status', ['published', 'hidden'])->where('slug', 'like', 'showcase-'.$type.'-%')->exists())
            || Booking::on($connection->getName())->where('reference', 'like', 'SC-BK-%')->exists()) {
            throw new RuntimeException('Showcase core cannot replace published inventory or historical fixtures.');
        }
    }

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        (new ShowcaseAccountsSeeder)->populate($connection, $anchor);
        (new ShowcaseCatalogSeeder)->populate($connection, $anchor);
    }

    protected static function privateShowcaseDirectory(string $relative): string
    {
        $private = realpath(storage_path('app/private'));
        $expected = $private === false ? false : $private.DIRECTORY_SEPARATOR.str_replace('/', DIRECTORY_SEPARATOR, $relative);
        if ($expected === false || realpath($expected) !== $expected || ! is_dir($expected)) {
            throw new RuntimeException('The isolated showcase directory has not been provisioned.');
        }

        return $expected;
    }

    protected static function showcaseMediaDisk(string $name): FilesystemAdapter
    {
        $relative = match ($name) {
            'provider-catalog' => 'showcase-media/catalog',
            'provider-portfolio' => 'showcase-media/portfolio',
            default => throw new RuntimeException('Unsupported showcase media disk.'),
        };
        $root = self::privateShowcaseDirectory($relative);
        $disk = config('filesystems.disks.'.$name);
        if (! is_array($disk) || ($disk['driver'] ?? null) !== 'local'
            || ! is_string($disk['root'] ?? null) || realpath($disk['root']) !== $root
            || ($disk['visibility'] ?? null) !== 'private' || ($disk['serve'] ?? false) !== false) {
            throw new RuntimeException('Refusing media writes outside the isolated showcase disk.');
        }

        return Storage::build(['driver' => 'local', 'root' => $root, 'visibility' => 'private',
            'directory_visibility' => 'private', 'serve' => false, 'throw' => true]);
    }

    protected static function showcaseCustomers(Connection $connection): Collection
    {
        return User::on($connection->getName())->where('role', 'customer')->where('status', 'active')
            ->whereNotNull('email_verified_at')->where('email', 'like', 'customer-%@capture-showcase.invalid')
            ->orderBy('email')->get();
    }

    protected static function showcaseAdmin(Connection $connection): User
    {
        return User::on($connection->getName())->where('role', 'admin')->where('status', 'active')
            ->where('email', 'admin-0001@capture-showcase.invalid')->firstOrFail();
    }

    protected static function publishedCatalog(Connection $connection): Collection
    {
        return collect(PublicCatalog::TYPES)->map(fn ($model, $type) => $model::on($connection->getName())
            ->where('status', 'published')->where('slug', 'like', 'showcase-'.$type.'-%')
            ->whereHas('category', fn ($category) => $category->where('is_active', true))
            ->whereHas('providerProfile', fn ($provider) => $provider->operational()->where('slug', 'like', 'showcase-provider-%'))
            ->whereHas('catalogImages')->orderBy('slug')->get());
    }

    public static function assertConfiguration(mixed $config, string $environment): void
    {
        if (! in_array($environment, ['local', 'development'], true)
            || ! is_array($config)
            || ($config['driver'] ?? null) !== 'mysql'
            || ($config['host'] ?? null) !== '127.0.0.1'
            || ! in_array($config['port'] ?? null, [3307, '3307'], true)
            || ($config['database'] ?? null) !== self::DATABASE
            || ($config['username'] ?? null) !== self::ACCOUNT
            || ! in_array($config['url'] ?? null, [null, ''], true)
            || ! in_array($config['unix_socket'] ?? null, [null, ''], true)
            || array_key_exists('read', $config)
            || array_key_exists('write', $config)) {
            throw new RuntimeException('Showcase refused: configure the dedicated local showcase connection.');
        }
    }

    public static function assertSchemaGrants(array $grants, bool $noActiveRole, bool $literalSchemas): void
    {
        $schema = $literalSchemas ? self::DATABASE : str_replace('_', "\_", self::DATABASE);
        $quoted = preg_quote(chr(96).$schema.chr(96).'.*', '/');
        $permissions = [];
        foreach ($grants as $row) {
            $grant = array_values((array) $row)[0] ?? '';
            if (str_contains($grant, ' WITH GRANT OPTION')) {
                throw new RuntimeException('Showcase refused: elevated account grants.');
            }
            if (str_starts_with($grant, 'GRANT USAGE ON *.* TO ')) {
                continue;
            }
            if (! preg_match('/^GRANT ([A-Z, ]+) ON '.$quoted.' TO /', $grant, $matches)) {
                throw new RuntimeException('Showcase refused: account grants outside the showcase schema.');
            }
            $permissions = array_merge($permissions, explode(', ', $matches[1]));
        }
        $required = ['SELECT', 'INSERT', 'UPDATE'];
        if (! $noActiveRole || array_diff($required, $permissions) || array_diff($permissions, [...$required, 'DELETE'])) {
            throw new RuntimeException('Showcase refused: account grants must be scoped showcase data access.');
        }
    }

    public static function assertServerIdentity(array $identity): void
    {
        $account = $identity['account_name'] ?? null;
        $version = $identity['server_version'] ?? null;

        if (($identity['schema_name'] ?? null) !== self::DATABASE
            || ! in_array($account, [self::ACCOUNT.'@localhost', self::ACCOUNT.'@127.0.0.1'], true)
            || ! is_string($version)
            || preg_match('/^8\.0\.46(?:$|[-+])/', $version) !== 1
            || stripos($version, 'mariadb') !== false) {
            throw new RuntimeException('Showcase refused: the connected database identity is outside the approved boundary.');
        }
    }
}
