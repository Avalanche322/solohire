#!/bin/sh
# Writes a compressed dump of the database to backups/.
set -eu
mkdir -p backups
file="backups/jobdesk-$(date +%Y%m%d-%H%M%S).dump"
docker compose --env-file .env.local exec -T db pg_dump -U jobdesk -Fc jobdesk > "$file"
echo "$file"
