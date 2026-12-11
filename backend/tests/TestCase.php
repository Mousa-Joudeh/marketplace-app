<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;
use Throwable;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $app = parent::createApplication();
        $db = $app['db']->connection();
        $schema = getenv('CONCURRENCY_TEST_DB_DATABASE');
        $port = getenv('CONCURRENCY_TEST_DB_PORT');
        $uuid = getenv('CONCURRENCY_TEST_DB_SERVER_UUID');

        if (! $app->environment('testing') || $app->configurationIsCached()
            || ! is_string($schema) || ! preg_match('/\Amarketplace_app(?:_[a-z0-9]+)*_test\z/', $schema)
            || ! is_string($uuid) || ! preg_match('/\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/i', $uuid)
            || ! filter_var($port, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]])
            || $app['config']->get('database.default') !== 'mysql' || $db->getDriverName() !== 'mysql'
            || $db->getConfig('host') !== '127.0.0.1' || (string) $db->getConfig('port') !== $port
            || $db->getDatabaseName() !== $schema || $db->getConfig('url') || $db->getConfig('unix_socket')
            || $db->getConfig('read') || $db->getConfig('write')) {
            throw new RuntimeException('The test database configuration does not match an explicitly approved isolated MySQL target.');
        }

        try {
            $server = $db->selectOne('SELECT VERSION() AS version, @@version_comment AS edition, @@port AS port,
                @@server_uuid AS uuid, DATABASE() AS schema_name, CURRENT_USER() AS account,
                CURRENT_ROLE() AS active_role, @@partial_revokes AS literal_schemas', [], false);
            $grants = $db->select('SHOW GRANTS FOR CURRENT_USER', [], false);
        } catch (Throwable) {
            throw new RuntimeException('Unable to verify the isolated MySQL target.');
        }

        if ($server->version !== '8.0.46' || ! preg_match('/\AMySQL (Community|Enterprise) Server\b/', $server->edition)
            || (string) $server->port !== $port || $server->uuid !== strtolower($uuid) || $server->schema_name !== $schema
            || $server->active_role !== 'NONE' || ! str_starts_with($server->account, $db->getConfig('username').'@')) {
            throw new RuntimeException('Connected MySQL identity differs from the approved test target.');
        }

        $grantSchema = $server->literal_schemas ? $schema : str_replace('_', '\_', $schema);
        $quote = chr(96);
        $scope = preg_quote($quote.$grantSchema.$quote.'.*', '/');
        $hasSchemaGrant = false;
        foreach ($grants as $row) {
            $grant = array_values((array) $row)[0];
            if (str_starts_with($grant, 'GRANT USAGE ON *.* TO ') && ! str_contains($grant, ' WITH GRANT OPTION')) {
                continue;
            }
            if (! preg_match('/\AGRANT ([A-Z_, ]+) ON '.$scope.' TO /', $grant, $matches) || str_contains($grant, ' WITH GRANT OPTION')
                || array_diff(explode(', ', $matches[1]), ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'DROP', 'INDEX', 'REFERENCES'])) {
                throw new RuntimeException('The test database account has privileges outside the allowed scope.');
            }
            $hasSchemaGrant = true;
        }
        if (! $hasSchemaGrant) {
            throw new RuntimeException('The test account has no isolated schema grant.');
        }

        return $app;
    }
}
