# --- 1. Build the React frontend ---
FROM node:22-slim AS frontend
WORKDIR /build
COPY Frontend-Core-Memory/package.json Frontend-Core-Memory/package-lock.json ./
RUN npm ci
COPY Frontend-Core-Memory/ ./
RUN npm run build

# --- 2. Symfony API + built frontend, served by one Apache ---
FROM php:8.4-apache
RUN apt-get update \
    && apt-get install -y --no-install-recommends unzip libpq-dev postgresql-client-17 \
    && rm -rf /var/lib/apt/lists/* \
    && docker-php-ext-install opcache pdo_pgsql \
    && a2enmod rewrite
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer

ENV APP_ENV=prod \
    APP_DEBUG=0 \
    APP_SHARE_DIR=var/share \
    DEFAULT_URI=http://localhost \
    MESSENGER_TRANSPORT_DSN=doctrine://default?auto_setup=0 \
    MAILER_DSN=null://null \
    CORS_ALLOW_ORIGIN='^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?$'

WORKDIR /app
COPY Backend-Core-Memory/composer.json Backend-Core-Memory/composer.lock Backend-Core-Memory/symfony.lock ./
RUN COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist
COPY Backend-Core-Memory/ ./
COPY --from=frontend /build/dist/ ./public/
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/core-memory.ini
COPY docker/entrypoint.sh /usr/local/bin/core-memory-entrypoint

# Symfony insists on a .env file; the real values are the ENV lines above.
# Pictures and backups must survive a rebuild, so link their folders to /data.
# The cache is built for PostgreSQL 17 without connecting; compose.yaml sets the real DATABASE_URL.
RUN touch .env \
    && COMPOSER_ALLOW_SUPERUSER=1 composer dump-autoload --no-dev --classmap-authoritative --no-scripts \
    && mkdir -p var /data \
    && ln -s /data/uploads public/uploads \
    && ln -s /data/backups var/backups \
    && APP_SECRET=build DATABASE_URL='postgresql://build@build/build?serverVersion=17' php bin/console cache:warmup \
    && chown -R www-data:www-data var /data

VOLUME /data
EXPOSE 80
ENTRYPOINT ["sh", "/usr/local/bin/core-memory-entrypoint"]
CMD ["apache2-foreground"]
