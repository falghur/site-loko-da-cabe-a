#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
bash infra/scripts/compose-local.sh \
  exec -T postgres sh -ec 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres' <<'SQL'
BEGIN;
DO $$
BEGIN
  IF current_setting('platform.cluster_kind', true) IS DISTINCT FROM 'development' THEN
    RAISE EXCEPTION 'A configuração do Adminer exige o PostgreSQL local de desenvolvimento.';
  END IF;
END $$;
ALTER ROLE CURRENT_USER IN DATABASE platform_core SET search_path TO platform, public;
ALTER ROLE CURRENT_USER IN DATABASE automotive SET search_path TO platform, public;
ALTER ROLE CURRENT_USER IN DATABASE martial_arts SET search_path TO platform, public;
COMMIT;
SQL
