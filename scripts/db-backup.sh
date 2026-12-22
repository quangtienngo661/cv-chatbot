#!/usr/bin/env bash
# Copies the server's database to a file on this machine: scripts/db-backup.sh user@server [file]
# The database holds provider settings, prompt versions and call records, never a CV or a question.
set -euo pipefail

server=${1:?usage: scripts/db-backup.sh user@server [file]}
file=${2:-cvf-$(date -u +%Y%m%dT%H%M%SZ).dump}

umask 077
# A dump that fails half way must not look like a backup.
trap 'rm -f "$file.part"' EXIT
# Single quotes: the database variables are read in the container, which has them.
ssh "$server" 'cd cv-chatbot && docker compose exec -T postgres sh -c '\''pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"'\''' >"$file.part"
mv "$file.part" "$file"
echo "Saved $file"
