<?php

namespace Tests\Unit;

use Database\Seeders\ShowcaseSeeder;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class ShowcaseSeederGuardTest extends TestCase
{
    private const CONFIG = [
        'driver' => 'mysql',
        'host' => '127.0.0.1',
        'port' => '3307',
        'database' => 'marketplace_app_showcase',
        'username' => 'marketplace_showcase',
    ];

    private const IDENTITY = [
        'schema_name' => 'marketplace_app_showcase',
        'account_name' => 'marketplace_showcase@localhost',
        'server_version' => '8.0.46',
    ];

    public function test_accepts_the_dedicated_local_identity(): void
    {
        ShowcaseSeeder::assertConfiguration(self::CONFIG, 'local');
        ShowcaseSeeder::assertServerIdentity(self::IDENTITY);
        $this->addToAssertionCount(2);
    }

    #[DataProvider('rejectedConfigurations')]
    public function test_rejects_unsafe_configuration(mixed $config, string $environment): void
    {
        $this->expectException(RuntimeException::class);
        ShowcaseSeeder::assertConfiguration($config, $environment);
    }

    public static function rejectedConfigurations(): array
    {
        return [
            'missing connection' => [null, 'local'],
            'development database' => [array_replace(self::CONFIG, ['database' => 'marketplace_app_dev']), 'local'],
            'test database' => [array_replace(self::CONFIG, ['database' => 'marketplace_app_provider_test']), 'local'],
            'production database' => [array_replace(self::CONFIG, ['database' => 'marketplace_app']), 'local'],
            'unknown database' => [array_replace(self::CONFIG, ['database' => 'marketplace_app_showcase_copy']), 'local'],
            'production application' => [self::CONFIG, 'production'],
            'test application' => [self::CONFIG, 'testing'],
            'remote server' => [array_replace(self::CONFIG, ['host' => 'mysql.example.test']), 'local'],
            'unknown port' => [array_replace(self::CONFIG, ['port' => 3306]), 'local'],
            'administrator account' => [array_replace(self::CONFIG, ['username' => 'root']), 'local'],
            'connection URL override' => [array_replace(self::CONFIG, ['url' => 'mysql://example.test/other']), 'local'],
            'socket override' => [array_replace(self::CONFIG, ['unix_socket' => '/tmp/mysql.sock']), 'local'],
            'split connection' => [array_replace(self::CONFIG, ['write' => ['host' => 'mysql.example.test']]), 'local'],
        ];
    }

    #[DataProvider('rejectedIdentities')]
    public function test_rejects_unsafe_server_reported_identity(array $identity): void
    {
        $this->expectException(RuntimeException::class);
        ShowcaseSeeder::assertServerIdentity($identity);
    }

    public static function rejectedIdentities(): array
    {
        return [
            'development database' => [array_replace(self::IDENTITY, ['schema_name' => 'marketplace_app_dev'])],
            'test database' => [array_replace(self::IDENTITY, ['schema_name' => 'marketplace_app_provider_test'])],
            'production database' => [array_replace(self::IDENTITY, ['schema_name' => 'marketplace_app'])],
            'unknown database' => [array_replace(self::IDENTITY, ['schema_name' => 'unknown'])],
            'global account' => [array_replace(self::IDENTITY, ['account_name' => 'marketplace_showcase@%'])],
            'unknown account' => [array_replace(self::IDENTITY, ['account_name' => 'root@localhost'])],
            'unverified server version' => [array_replace(self::IDENTITY, ['server_version' => '8.0.45'])],
            'missing identity' => [[]],
        ];
    }
}
