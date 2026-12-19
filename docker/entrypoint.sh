#!/bin/sh
set -e

# The SQLite file used before the move to PostgreSQL. It only stays here until its data is moved.
sqlite=/data/core-memory.db
mkdir -p /data/uploads /data/backups

# First start only: take over the database and pictures of a non-Docker install, if there is one.
if [ ! -s /data/app_secret ] && [ ! -f "$sqlite" ] && [ -f /import/var/data_dev.db ]; then
    echo "First start: importing existing data from Backend-Core-Memory"
    if [ -d /import/public/uploads ]; then
        cp -R /import/public/uploads/. /data/uploads/
    fi
    cp /import/var/data_dev.db "$sqlite.tmp"
    mv "$sqlite.tmp" "$sqlite"
fi

# A random secret, generated once and kept with the data.
if [ ! -s /data/app_secret ]; then
    (umask 077; php -r 'echo bin2hex(random_bytes(32));' > /data/app_secret)
fi
APP_SECRET=$(cat /data/app_secret)
export APP_SECRET

chown -R www-data:www-data /data

console() {
    setpriv --reuid=www-data --regid=www-data --init-groups php bin/console --no-interaction "$@"
}

# Creates the tables on first start and upgrades them after updates.
console doctrine:migrations:migrate --allow-no-migration

# Move the data from SQLite to PostgreSQL once, then keep the old file as a backup.
if [ -f "$sqlite" ]; then
    (
        # Bring an older file up to the current schema first.
        export DATABASE_URL="sqlite:///$sqlite"
        console doctrine:migrations:migrate --allow-no-migration
    )
    console app:import-sqlite "$sqlite"
    mv "$sqlite" "/data/backups/core-memory.pre-postgres.$(date +%Y-%m-%d_%H%M%S).db"
fi

exec "$@"
