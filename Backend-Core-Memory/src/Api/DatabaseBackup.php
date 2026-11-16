<?php

namespace App\Api;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Platforms\SQLitePlatform;

/** Copies the SQLite database file aside before risky bulk operations. */
final class DatabaseBackup
{
    public function __construct(
        private readonly Connection $connection,
        private readonly string $backupDir,
    ) {
    }

    /** @return string|null the backup file name, or null when the database is not a SQLite file */
    public function create(string $label): ?string
    {
        if (!$this->connection->getDatabasePlatform() instanceof SQLitePlatform) {
            return null;
        }
        $path = $this->connection->getParams()['path'] ?? null;
        if (!\is_string($path) || !is_file($path)) {
            return null;
        }
        if (!is_dir($this->backupDir) && !@mkdir($this->backupDir, 0775, true) && !is_dir($this->backupDir)) {
            return null;
        }

        $name = \sprintf('%s.%s.%s.db', pathinfo($path, \PATHINFO_FILENAME), $label, date('Y-m-d_His'));

        return @copy($path, $this->backupDir.'/'.$name) ? $name : null;
    }
}
