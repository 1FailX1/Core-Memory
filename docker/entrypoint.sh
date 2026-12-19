#!/bin/sh
set -e

db=/data/core-memory.db
mkdir -p /data/uploads /data/backups

# First start only: take over the database and pictures of a non-Docker install, if there is one.
if [ ! -f "$db" ] && [ -f /import/var/data_dev.db ]; then
    echo "First start: importing existing data from Backend-Core-Memory"
    if [ -d /import/public/uploads ]; then
        cp -R /import/public/uploads/. /data/uploads/
    fi
    cp /import/var/data_dev.db "$db.tmp"
    mv "$db.tmp" "$db"
fi

# A random secret, generated once and kept with the data.
if [ ! -s /data/app_secret ]; then
    (umask 077; php -r 'echo bin2hex(random_bytes(32));' > /data/app_secret)
fi
APP_SECRET=$(cat /data/app_secret)
export APP_SECRET

chown -R www-data:www-data /data

# Creates the database on first start and upgrades it after updates.
setpriv --reuid=www-data --regid=www-data --init-groups \
    php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration

exec "$@"
