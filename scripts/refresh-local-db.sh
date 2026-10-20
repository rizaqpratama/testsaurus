#!/bin/sh
# Replace the local development database with a Testsaurus production dump.
#
# Usage:
#   scripts/refresh-local-db.sh [dump-file]
#
# With no argument, the newest ~/Downloads/testsaurus*.dump is used.
# Connection settings are read from backend/.env, so the restored database is
# the one the backend already uses (DB_NAME).
#
# The dump is restored as the local PostgreSQL superuser because production
# dumps create the vector, pg_trgm and uuid-ossp extensions. The target
# database is still owned by DB_USERNAME, so the application keeps working.
#
# Local PostgreSQL 18 listens on 127.0.0.1:55442. The Homebrew PG16 cluster on
# port 5432 is a different server and is not touched.
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
env_file="$root/backend/.env"
[ -f "$env_file" ] || { echo "missing $env_file" >&2; exit 1; }

env_value() {
  awk -F= -v key="$1" '$1 == key { sub(/^[^=]*=/, ""); print; exit }' "$env_file"
}

db_host="${DB_HOST:-$(env_value DB_HOST)}"
db_port="${DB_PORT:-$(env_value DB_PORT)}"
db_user="${DB_USERNAME:-$(env_value DB_USERNAME)}"
db_password="${DB_PASSWORD:-$(env_value DB_PASSWORD)}"
db_name="${DB_NAME:-$(env_value DB_NAME)}"
db_host="${db_host:-127.0.0.1}"
db_port="${db_port:-55442}"

# This utility is intentionally local-only, even when backend/.env was copied
# from another environment. libpq address/service overrides must not redirect it.
case "$db_host" in
  localhost|127.0.0.1|::1) ;;
  *) echo "refusing non-loopback database host: $db_host" >&2; exit 1 ;;
esac
unset PGHOSTADDR PGSERVICE PGSERVICEFILE
case "$db_port" in
  ''|*[!0-9]*) echo "invalid database port" >&2; exit 1 ;;
esac
[ "$db_port" -ge 1 ] && [ "$db_port" -le 65535 ] || {
  echo "invalid database port" >&2; exit 1
}

[ -n "$db_user" ] && [ -n "$db_name" ] || {
  echo "DB_USERNAME and DB_NAME must be set in $env_file" >&2
  exit 1
}
case "$db_name" in
  postgres|template0|template1|*[!a-zA-Z0-9_-]*)
    echo "refusing reserved or invalid database name" >&2; exit 1 ;;
esac

dump="${1:-}"
if [ -z "$dump" ]; then
  dump="$(ls -1t "$HOME"/Downloads/testsaurus*.dump 2>/dev/null | head -n 1)"
fi
[ -n "$dump" ] && [ -f "$dump" ] || {
  echo "no dump found; pass a path or place testsaurus*.dump in ~/Downloads" >&2
  exit 1
}

# pg_restore is not on PATH in a plain macOS shell; prefer the Homebrew PG18
# binaries so the client version matches the dump. PG_BIN_DIR supports an
# explicit client installation and isolated command stubs in regression tests.
for dir in "${PG_BIN_DIR:-}" /opt/homebrew/opt/postgresql@18/bin /opt/homebrew/opt/postgresql/bin; do
  if [ -x "$dir/pg_restore" ]; then
    PATH="$dir:$PATH"
    break
  fi
done
command -v pg_restore >/dev/null 2>&1 || {
  echo "pg_restore not found; install Homebrew postgresql@18 first" >&2
  exit 1
}

superuser="${PG_SUPERUSER:-$(id -un)}"
backup_dir="${BACKUP_DIR:-$HOME/Downloads/testsaurus-local-backups}"
keep_backups="${KEEP_BACKUPS:-3}"
case "$keep_backups" in
  ''|*[!0-9]*) echo "KEEP_BACKUPS must be a positive integer" >&2; exit 1 ;;
esac
[ "$keep_backups" -ge 1 ] && [ "$keep_backups" -le 1000 ] || {
  echo "KEEP_BACKUPS must be between 1 and 1000" >&2; exit 1
}

# Validate the archive before taking any destructive action.
pg_restore --list "$dump" >/dev/null

if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:3001 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "warning: the backend is listening on port 3001; restart it after this refresh" >&2
fi

mkdir -p "$backup_dir"
stamp="$(date +%Y%m%d_%H%M%S)"
safety="$backup_dir/${db_name}_pre_refresh_${stamp}_$$.dump"

if ! exists="$(PGPASSWORD="$db_password" psql -h "$db_host" -p "$db_port" -U "$db_user" -d postgres -At \
  -v ON_ERROR_STOP=1 -v "target_db=$db_name" <<'SQL'
SELECT 1 FROM pg_database WHERE datname = :'target_db';
SQL
)"; then
  echo "database existence check failed; refusing to replace the database" >&2
  exit 1
fi
if [ "$exists" = 1 ]; then
  echo "==> backing up current $db_name to $safety"
  PGPASSWORD="$db_password" pg_dump -h "$db_host" -p "$db_port" -U "$db_user" -d "$db_name" -Fc -f "$safety"
  [ -s "$safety" ] || { echo "safety backup is empty; refusing to replace the database" >&2; exit 1; }
elif [ -n "$exists" ]; then
  echo "unexpected database existence result; refusing to replace the database" >&2
  exit 1
else
  echo "==> $db_name does not exist yet; skipping safety backup"
fi

echo "==> recreating $db_name"
dropdb -h "$db_host" -p "$db_port" -U "$superuser" --force --if-exists -- "$db_name"
createdb -h "$db_host" -p "$db_port" -U "$superuser" -O "$db_user" -- "$db_name"

psql -h "$db_host" -p "$db_port" -U "$superuser" -d "$db_name" -v ON_ERROR_STOP=1 \
  -c 'CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' \
  >/dev/null

echo "==> restoring $dump"
log="$(mktemp "${TMPDIR:-/tmp}/testsaurus-restore.XXXXXX")"
if ! pg_restore -h "$db_host" -p "$db_port" -U "$superuser" -d "$db_name" --verbose "$dump" >"$log" 2>&1; then
  echo "restore failed; last lines:" >&2
  tail -n 40 "$log" >&2
  exit 1
fi
if grep -q '^pg_restore: error:' "$log"; then
  echo "restore completed with errors; see $log" >&2
  grep '^pg_restore: error:' "$log" >&2
  exit 1
fi
rm -f "$log"

# Retain every recovery backup when restore fails. Rotate only after success.
ls -1t "$backup_dir"/"${db_name}"_pre_refresh_*.dump 2>/dev/null \
  | tail -n +$((keep_backups + 1)) \
  | while IFS= read -r old; do
      rm -f "$old"
    done

echo "==> analyzing"
psql -h "$db_host" -p "$db_port" -U "$superuser" -d "$db_name" -v ON_ERROR_STOP=1 \
  -c 'ANALYZE;' >/dev/null

tables="$(PGPASSWORD="$db_password" psql -h "$db_host" -p "$db_port" -U "$db_user" -d "$db_name" -Atc \
  "select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE';")"
migrations="$(PGPASSWORD="$db_password" psql -h "$db_host" -p "$db_port" -U "$db_user" -d "$db_name" -Atc \
  'select count(*) from migrations;' 2>/dev/null || printf 'n/a')"

echo "==> done: $db_name has $tables tables and $migrations migrations"
echo "    backend/.env already points at $db_name"
echo "    start the backend to apply any migrations newer than the dump"
echo "    note: this restores Postgres only; S3/MinIO objects are not included"
