<?php

namespace App\Api;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Platforms\PostgreSQLPlatform;
use Doctrine\DBAL\Platforms\SQLitePlatform;
use Psr\Log\LoggerInterface;
use Symfony\Component\Process\Exception\ExceptionInterface;
use Symfony\Component\Process\Process;

/** Saves a copy of the database before risky bulk operations: a file copy for SQLite, a pg_dump for PostgreSQL. */
final class DatabaseBackup
{
    public function __construct(
        private readonly Connection $connection,
        private readonly LoggerInterface $logger,
        private readonly string $backupDir,
    ) {
    }

    /** @return string|null the backup file name, or null when no backup could be made */
    public function create(string $label): ?string
    {
        if (!is_dir($this->backupDir) && !@mkdir($this->backupDir, 0775, true) && !is_dir($this->backupDir)) {
            return null;
        }

        $platform = $this->connection->getDatabasePlatform();
        $suffix = \sprintf('%s.%s', $label, date('Y-m-d_His'));

        return match (true) {
            $platform instanceof SQLitePlatform => $this->copySqliteFile($suffix),
            $platform instanceof PostgreSQLPlatform => $this->dumpPostgres($suffix),
            default => null,
        };
    }

    private function copySqliteFile(string $suffix): ?string
    {
        $path = $this->connection->getParams()['path'] ?? null;
        if (!\is_string($path) || !is_file($path)) {
            return null;
        }
        $name = \sprintf('%s.%s.db', pathinfo($path, \PATHINFO_FILENAME), $suffix);

        return @copy($path, $this->backupDir.'/'.$name) ? $name : null;
    }

    private function dumpPostgres(string $suffix): ?string
    {
        $params = $this->connection->getParams();
        $database = (string) $this->connection->getDatabase();
        $name = \sprintf('%s.%s.sql', $database, $suffix);
        $file = $this->backupDir.'/'.$name;

        try {
            (new Process(
                ['pg_dump', '--clean', '--if-exists', '--no-owner', '--file', $file],
                env: [
                    'PGHOST' => $params['host'] ?? 'localhost',
                    'PGPORT' => (string) ($params['port'] ?? 5432),
                    'PGUSER' => $params['user'] ?? '',
                    'PGPASSWORD' => $params['password'] ?? '',
                    'PGDATABASE' => $database,
                ],
            ))->mustRun();
        } catch (ExceptionInterface $e) {
            $this->logger->error('Database backup failed: '.$e->getMessage());
            @unlink($file);

            return null;
        }

        return $name;
    }
}
