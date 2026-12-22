<?php

namespace Tests;

use Illuminate\Database\Connection;
use Illuminate\Foundation\Application;
use RuntimeException;
use Throwable;

final class TestDatabaseGuard
{
    public const DATABASE = 'capture_test';

    public const VERSION = '10.4.32-MariaDB';

    public const ACCOUNT = 'capture_test_runner@127.0.0.1';

    public static function verify(Application $app, Connection $db): object
    {
        if (! $app->environment('testing') || $app->configurationIsCached()
            || $app['config']->get('database.default') !== 'mysql' || $db->getDriverName() !== 'mysql'
            || $db->getConfig('host') !== '127.0.0.1' || (string) $db->getConfig('port') !== '3306'
            || $db->getDatabaseName() !== self::DATABASE || $db->getConfig('username') !== 'capture_test_runner'
            || $db->getConfig('url') || $db->getConfig('unix_socket')
            || $db->getConfig('read') || $db->getConfig('write')) {
            throw new RuntimeException('The database configuration is outside the isolated Capture test target.');
        }

        try {
            $server = $db->selectOne('SELECT CONNECTION_ID() AS id, VERSION() AS version, @@port AS port,
                DATABASE() AS schema_name, CURRENT_USER() AS account, CURRENT_ROLE() AS active_role', [], false);
        } catch (Throwable) {
            throw new RuntimeException('Unable to verify the isolated MariaDB test connection.');
        }

        if ($server->version !== self::VERSION || (int) $server->port !== 3306
            || $server->schema_name !== self::DATABASE || $server->account !== self::ACCOUNT
            || $server->active_role !== null) {
            throw new RuntimeException('Connected MariaDB identity is outside the isolated test target.');
        }
        return $server;
    }
}
