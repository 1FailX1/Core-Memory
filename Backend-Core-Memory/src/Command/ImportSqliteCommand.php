<?php

namespace App\Command;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Platforms\PostgreSQLPlatform;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/** One-time move from the former SQLite file to PostgreSQL. All or nothing; the SQLite file is only read. */
#[AsCommand('app:import-sqlite', 'Copies all memories, types and settings from a SQLite file into an empty PostgreSQL database.')]
final class ImportSqliteCommand extends Command
{
    /** In foreign key order. */
    private const TABLES = [
        'memory_type' => ['id', 'type', 'color', 'shape', 'kind', 'position'],
        'memory_entry' => [
            'id', 'title', 'description', 'date_start', 'date_end', 'date_precision', 'color', 'tags',
            'people', 'place', 'images', 'created_at', 'updated_at', 'memory_type_id',
        ],
        'app_setting' => ['setting_key', 'setting_value'],
    ];

    public function __construct(private readonly Connection $connection)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addArgument('file', InputArgument::REQUIRED, 'Path of the SQLite database');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $file = $input->getArgument('file');

        if (!$this->connection->getDatabasePlatform() instanceof PostgreSQLPlatform) {
            $io->error('The target database must be PostgreSQL.');

            return Command::FAILURE;
        }
        if (!is_file($file)) {
            $io->error(\sprintf('"%s" does not exist.', $file));

            return Command::FAILURE;
        }
        if ((int) $this->connection->fetchOne('SELECT COUNT(*) FROM memory_entry') > 0) {
            $io->warning('PostgreSQL already contains memories; nothing was imported.');

            return Command::SUCCESS;
        }

        $source = new \PDO('sqlite:'.$file, options: [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]);
        $counts = $this->connection->transactional(function (Connection $target) use ($source): array {
            // The built-in types were seeded by the migration; the SQLite file brings its own.
            $target->executeStatement('DELETE FROM memory_type');

            $counts = [];
            foreach (self::TABLES as $table => $columns) {
                $counts[$table] = 0;
                $rows = $source->query(\sprintf('SELECT %s FROM %s', implode(', ', $columns), $table), \PDO::FETCH_ASSOC);
                foreach ($rows as $row) {
                    $target->insert($table, $row);
                    ++$counts[$table];
                }
                // Ids were copied as they are, so new rows have to continue after the highest one.
                if ('id' === $columns[0]) {
                    $target->executeStatement(\sprintf(
                        "SELECT setval(pg_get_serial_sequence('%1\$s', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM %1\$s",
                        $table,
                    ));
                }
            }

            return $counts;
        });

        $io->success(\sprintf(
            'Imported %d memories, %d types and %d settings from SQLite.',
            $counts['memory_entry'], $counts['memory_type'], $counts['app_setting'],
        ));

        return Command::SUCCESS;
    }
}
