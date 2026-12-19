<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\SQLitePlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261116182510 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Overhaul: type kind/shape/order, fuzzy dates, tags, people, place, image lists, settings.';
    }

    public function up(Schema $schema): void
    {
        $this->skipIf(!$this->connection->getDatabasePlatform() instanceof SQLitePlatform, 'SQLite only; PostgreSQL starts from Version20261219170000.');

        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE app_setting (setting_key VARCHAR(64) NOT NULL, setting_value CLOB DEFAULT NULL, PRIMARY KEY (setting_key))');
        $this->addSql('CREATE TEMPORARY TABLE __temp__memory_entry AS SELECT id, title, description, date_start, date_end, created_at, updated_at, memory_type_id, color FROM memory_entry');
        $this->addSql('DROP TABLE memory_entry');
        $this->addSql('CREATE TABLE memory_entry (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, title VARCHAR(255) NOT NULL, description CLOB DEFAULT NULL, date_start DATE DEFAULT NULL, date_end DATE DEFAULT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, memory_type_id INTEGER DEFAULT NULL, color VARCHAR(255) DEFAULT NULL, date_precision VARCHAR(10) DEFAULT \'day\' NOT NULL, tags CLOB DEFAULT \'[]\' NOT NULL, people CLOB DEFAULT \'[]\' NOT NULL, place VARCHAR(255) DEFAULT NULL, images CLOB DEFAULT \'[]\' NOT NULL, CONSTRAINT FK_CC36831CF60B724C FOREIGN KEY (memory_type_id) REFERENCES memory_type (id) ON UPDATE NO ACTION ON DELETE NO ACTION NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('INSERT INTO memory_entry (id, title, description, date_start, date_end, created_at, updated_at, memory_type_id, color) SELECT id, title, description, date_start, date_end, created_at, updated_at, memory_type_id, color FROM __temp__memory_entry');
        $this->addSql('DROP TABLE __temp__memory_entry');
        $this->addSql('CREATE INDEX IDX_CC36831CF60B724C ON memory_entry (memory_type_id)');
        $this->addSql('CREATE INDEX idx_memory_entry_date_start ON memory_entry (date_start)');
        $this->addSql('ALTER TABLE memory_type ADD COLUMN shape VARCHAR(20) DEFAULT \'circle\' NOT NULL');
        $this->addSql('ALTER TABLE memory_type ADD COLUMN kind VARCHAR(10) DEFAULT \'event\' NOT NULL');
        $this->addSql('ALTER TABLE memory_type ADD COLUMN position INTEGER DEFAULT 0 NOT NULL');

        // --- data: give the original built-in types their behaviour, look and order ---
        $defaults = [
            // name, kind, shape, colour, position
            ['Core Memory', 'event', 'star', '#f5a524', 0],
            ['Major Event', 'event', 'circle', '#ef4444', 1],
            ['Minor Event', 'event', 'ring', '#64748b', 2],
            ['Major Period', 'era', 'square', '#6366f1', 3],
            ['Minor Period', 'period', 'square', '#10b981', 4],
        ];
        $this->addSql('UPDATE memory_type SET position = 10 + id');
        foreach ($defaults as [$name, $kind, $shape, $color, $position]) {
            $this->addSql(
                'UPDATE memory_type SET kind = ?, shape = ?, position = ?, color = COALESCE(NULLIF(TRIM(color), \'\'), ?) WHERE type = ?',
                [$kind, $shape, $position, $color, $name],
            );
            // Seed the built-ins on a brand-new database.
            $this->addSql(
                'INSERT INTO memory_type (type, kind, shape, color, position) SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM memory_type WHERE type = ?)',
                [$name, $kind, $shape, $color, $position, $name],
            );
        }
        // A colour value that is not a colour was stored for this type; restore the intended gold.
        $this->addSql('UPDATE memory_type SET color = \'#f5a524\' WHERE type = \'Core Memory\' AND color = \'23e23er2\'');
        // Blank and padded colours on entries mean "use the type colour".
        $this->addSql('UPDATE memory_entry SET color = NULLIF(TRIM(color), \'\')');
    }

    public function down(Schema $schema): void
    {
        $this->skipIf(!$this->connection->getDatabasePlatform() instanceof SQLitePlatform, 'SQLite only; PostgreSQL starts from Version20261219170000.');

        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('DROP TABLE app_setting');
        $this->addSql('CREATE TEMPORARY TABLE __temp__memory_entry AS SELECT id, title, description, date_start, date_end, color, created_at, updated_at, memory_type_id FROM memory_entry');
        $this->addSql('DROP TABLE memory_entry');
        $this->addSql('CREATE TABLE memory_entry (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, title VARCHAR(255) NOT NULL, description CLOB DEFAULT NULL, date_start DATE DEFAULT NULL, date_end DATE DEFAULT NULL, color VARCHAR(255) DEFAULT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, memory_type_id INTEGER DEFAULT NULL, image CLOB DEFAULT NULL, CONSTRAINT FK_CC36831CF60B724C FOREIGN KEY (memory_type_id) REFERENCES memory_type (id) NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('INSERT INTO memory_entry (id, title, description, date_start, date_end, color, created_at, updated_at, memory_type_id) SELECT id, title, description, date_start, date_end, color, created_at, updated_at, memory_type_id FROM __temp__memory_entry');
        $this->addSql('DROP TABLE __temp__memory_entry');
        $this->addSql('CREATE INDEX IDX_CC36831CF60B724C ON memory_entry (memory_type_id)');
        $this->addSql('CREATE TEMPORARY TABLE __temp__memory_type AS SELECT id, type, color FROM memory_type');
        $this->addSql('DROP TABLE memory_type');
        $this->addSql('CREATE TABLE memory_type (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, type VARCHAR(255) NOT NULL, color VARCHAR(255) DEFAULT NULL)');
        $this->addSql('INSERT INTO memory_type (id, type, color) SELECT id, type, color FROM __temp__memory_type');
        $this->addSql('DROP TABLE __temp__memory_type');
    }
}
