#!/bin/sh
set -eu
umask 077

if [ "$#" -ne 1 ]; then
  echo "Informe um banco novo com sufixo _restore_test no cluster de teste." >&2
  exit 2
fi
target=$1
if ! printf '%s\n' "$target" | grep -Eq '^[a-z][a-z0-9_]{0,49}_restore_test$'; then
  echo "Nome de restauração inválido." >&2
  exit 2
fi
cluster=$(psql -h /var/run/postgresql -X -U "$POSTGRES_USER" -d postgres -Atc "SELECT current_setting('platform.cluster_kind', true)")
if [ "$cluster" != test ]; then
  echo "Restauração permitida apenas no cluster descartável." >&2
  exit 2
fi

archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
cat >"$archive"
pg_restore --list "$archive" >/dev/null
# CREATE DATABASE fails atomically if the target exists. Never clean or reuse it.
createdb -h /var/run/postgresql -U "$POSTGRES_USER" --template=template0 "$target"
psql -h /var/run/postgresql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c "REVOKE ALL ON DATABASE $target FROM PUBLIC" >/dev/null
if ! PGOPTIONS="-c log_min_error_statement=panic -c log_error_verbosity=terse" \
  pg_restore -h /var/run/postgresql -U "$POSTGRES_USER" --dbname="$target" --single-transaction --exit-on-error --no-owner --no-acl "$archive" 2>/dev/null; then
  echo "Restauração falhou. O banco novo foi mantido para inspeção." >&2
  exit 1
fi
