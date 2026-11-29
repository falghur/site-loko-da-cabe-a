#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
bash infra/scripts/setup-local-env.sh
dc() { bash infra/scripts/compose-local.sh "$@"; }
dc config --quiet
dc build automotive-web
dc run --rm --no-deps -T --entrypoint sh api -ec '
  for name in PLATFORM_CORE_RUNTIME_PASSWORD PLATFORM_AUTOMOTIVE_RUNTIME_PASSWORD PLATFORM_MARTIAL_ARTS_RUNTIME_PASSWORD ADMIN_AUTH_BRIDGE_KEY AUTH_BRIDGE_KEY AUTH_SECRET; do
    if ! printenv "$name" | grep -Eq "^[A-Za-z0-9_-]{24,}$"; then
      echo "Configuração ausente ou inválida: $name" >&2
      exit 2
    fi
  done
'
dc run --rm --no-deps -T --entrypoint sh db-tools -ec '
  for name in PLATFORM_CORE_MIGRATOR_PASSWORD PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD LEGACY_DATABASE_URL LEGACY_RUNTIME_DATABASE_URL; do
    if ! printenv "$name" | grep -q .; then
      echo "Configuração ausente: $name" >&2
      exit 2
    fi
  done
'
dc up -d --wait postgres
dc run --rm -T db-tools exec sh -ec 'DATABASE_URL="$LEGACY_DATABASE_URL" pnpm db:migrate'
dc run --rm -T db-tools --filter @platform/database provision
dc run --rm -T db-tools --filter @platform/database migrate
bash infra/scripts/configure-local-adminer.sh
dc up -d --wait
dc exec -T api node -e 'fetch("http://127.0.0.1:3000/health/ready").then(response => { if (!response.ok) process.exitCode = 1; }).catch(() => { process.exitCode = 1; })'
dc ps
