#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
env_file=${LOCAL_BOOTSTRAP_ENV_FILE:-.env}
export LOCAL_BOOTSTRAP_ENV_FILE="$env_file"
exec docker compose --env-file "$env_file" \
  -p "${LOCAL_BOOTSTRAP_PROJECT:-meuprojeto}" -f compose.yaml -f compose.dev.yaml "$@"
