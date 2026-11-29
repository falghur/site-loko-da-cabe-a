#!/bin/sh
set -eu

if [ "$#" -ne 1 ]; then
  echo "Informe exatamente um banco do cluster local." >&2
  exit 2
fi
database=$1
cluster=$(psql -h /var/run/postgresql -X -U "$POSTGRES_USER" -d postgres -Atc "SELECT current_setting('platform.cluster_kind', true)")
case "$cluster:$database" in
  development:platform_core|development:automotive|development:martial_arts|\
  test:platform_core_test|test:automotive_test|test:martial_arts_test) ;;
  *) echo "Banco incompatível com o cluster selecionado." >&2; exit 2 ;;
esac

# The archive is streamed to stdout. Roles are provisioned separately.
exec pg_dump -h /var/run/postgresql -U "$POSTGRES_USER" --format=custom --no-password --dbname="$database"
