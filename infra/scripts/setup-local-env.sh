#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
env_file=${LOCAL_BOOTSTRAP_ENV_FILE:-.env}
umask 077
set -o noclobber

if [[ -e "$env_file" || -L "$env_file" ]]; then
  for group in runtime migrator test; do
    target="$env_file.internal.$group"
    if [[ -f "$target" ]]; then continue; fi
    if [[ ! -f "$env_file.internal" ]]; then
      printf '%s\n' "Arquivo interno ausente. Recupere as senhas a partir da configuração do volume existente." >&2
      exit 2
    fi
    case "$group" in
      runtime) pattern='^PLATFORM_(CORE|AUTOMOTIVE|MARTIAL_ARTS)_RUNTIME_PASSWORD='; expected=3 ;;
      migrator) pattern='^PLATFORM_(CORE|AUTOMOTIVE|MARTIAL_ARTS)_MIGRATOR_PASSWORD='; expected=3 ;;
      test) pattern='^TEST_PLATFORM_(CORE|AUTOMOTIVE|MARTIAL_ARTS)_(RUNTIME|MIGRATOR)_PASSWORD='; expected=6 ;;
    esac
    awk -v pattern="$pattern" -v expected="$expected" '
      $0 ~ pattern { line=$0; sub(/^TEST_/, "", line); lines[++count]=line }
      END {
        if (count != expected) exit 1
        for (i=1; i<=count; i++) print lines[i]
      }
    ' "$env_file.internal" | { credentials=$(cat); [[ -n "$credentials" ]] && printf '%s\n' "$credentials" > "$target"; }
  done
  exit 0
fi

secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
app_key() { head -c 32 /dev/urandom | base64 | tr '/+' '_-' | tr -d '=\n'; }
postgres_password=$(secret)
test_password=$(secret)

{
  printf '# Portas e endereços locais (use .env.example para ajustes)\n'
  printf '\n# PostgreSQL local e acesso pelo Adminer\n'
  printf 'POSTGRES_PASSWORD=%s\n' "$postgres_password"
  printf '\n# Conexões do Automotive legado\n'
  printf 'DATABASE_URL=postgresql://automotive:%s@postgres:5432/automotive\n' "$postgres_password"
  printf 'LEGACY_RUNTIME_DATABASE_URL=postgresql://platform_automotive_legacy_runtime:%s@postgres:5432/automotive\n' "$(secret)"
  printf '\n# Autenticação dos sites e do painel\n'
  for key in APP_SECRET AUTH_SECRET AUTH_BRIDGE_KEY ADMIN_AUTH_BRIDGE_KEY; do
    printf '%s=%s\n' "$key" "$(app_key)"
  done
  printf '\n# PostgreSQL descartável para testes\n'
  printf 'TEST_POSTGRES_PASSWORD=%s\n' "$test_password"
  printf 'TEST_DATABASE_URL=postgresql://automotive_test:%s@postgres-test:5432/automotive_test\n' "$test_password"
  printf 'TEST_LEGACY_RUNTIME_DATABASE_URL=postgresql://platform_automotive_legacy_runtime_test:%s@postgres-test:5432/automotive_test\n' "$(secret)"
} > "$env_file"

for role in RUNTIME MIGRATOR; do
  for domain in CORE AUTOMOTIVE MARTIAL_ARTS; do
    printf 'PLATFORM_%s_%s_PASSWORD=%s\n' "$domain" "$role" "$(secret)"
  done > "$env_file.internal.${role,,}"
done
for role in RUNTIME MIGRATOR; do
  for domain in CORE AUTOMOTIVE MARTIAL_ARTS; do
    printf 'PLATFORM_%s_%s_PASSWORD=%s\n' "$domain" "$role" "$(secret)"
  done
done > "$env_file.internal.test"
