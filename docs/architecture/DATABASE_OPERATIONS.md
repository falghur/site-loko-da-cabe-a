# PostgreSQL local

O Compose mantém PostgreSQL 18.7 em `automotive-pg`, sem porta publicada. Em volumes novos, `POSTGRES_DB=postgres` mantém a inicialização no banco de manutenção e o provisionador cria os três bancos com proprietários próprios. Um único processo hospeda `platform_core`, `automotive` e `martial_arts`. O perfil `test` usa o PostgreSQL descartável do GOAL 01, em tmpfs e rede interna exclusiva, para `platform_core_test`, `automotive_test` e `martial_arts_test`.

## Papéis e permissões

| Papel | Escopo |
| --- | --- |
| Administrador legado (`POSTGRES_USER`) | Provisionamento explícito com ferramentas e manutenção local. A CLI legada mantém a URL original `DATABASE_URL` para aplicar migrations explicitamente. |
| `platform_{core,automotive,martial_arts}_owner` | Papel NOLOGIN que possui o banco criado pelo provisionador. O banco Automotive inicializado pelo GOAL 01 mantém seu proprietário legado. |
| `platform_{core,automotive,martial_arts}_migrator` | Login no próprio banco, proprietário dos schemas `platform` e `platform_migrations`. Sem criação de bancos, schemas independentes ou papéis. |
| `platform_{core,automotive,martial_arts}_runtime` | Login no próprio banco, USAGE em `platform` e SELECT/INSERT/UPDATE/DELETE nas tabelas desse schema. Sem DDL, ledger ou tabelas legadas. No core, a migration 002 restringe escrita runtime a sessões e limites de login. |
| `platform_automotive_legacy_runtime` | Login somente em `automotive`, para as rotas SSR e o CLI de provisionamento de conta. DML limitado às três tabelas legadas. |
| Papéis com sufixo `_test` | Permissões equivalentes na instância de teste, com credenciais próprias. |

O HBA restringe cada papel gerenciado ao banco designado, inclusive contra bancos comuns com CONNECT para PUBLIC. O provisionador revoga os privilégios PUBLIC nos bancos gerenciados e o CREATE no schema `public`. O login configurado do Automotive legado recebe CONNECT explícito quando usa o banco local em conflito. Os pools Nest recebem somente as três senhas runtime, têm limite de quatro conexões cada e fecham no shutdown. Nomes fixos e credenciais por variável evitam que a API use o administrador por engano.

## Provisionamento e migrations

Use a função `dc` do [README](../../README.md). Em volume existente, mantenha o mesmo nome de projeto e as credenciais administrativas originais. Certifique-se de que a instância está saudável e que `DATABASE_URL` segue apontando para o legado. A aplicação recebe a URL separada `LEGACY_RUNTIME_DATABASE_URL` e usa as mesmas tabelas e sessões. Volumes com o banco legado sob outro nome exigem um plano explícito antes de aplicar esta configuração. Provisionar novamente usa os valores atuais do ambiente para reaplicar as credenciais e permissões gerenciadas.

```bash
dc up -d --wait postgres
dc run --rm db-tools --filter @platform/database provision
dc run --rm db-tools --filter @platform/database status
dc run --rm db-tools --filter @platform/database migrate
dc run --rm db-tools --filter @platform/database status
dc up -d --wait
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/health/ready
curl -fsS http://localhost:3000/openapi.json
```

`migrate` e `status` aceitam opcionalmente `core`, `automotive` ou `martial-arts`. O runner Drizzle executa SQL versionado em ordem, sob lock transacional, com ledger SHA-256 por banco. Uma migration já aplicada e divergente interrompe o comando. Nenhuma migration roda na inicialização de contêineres. Após aplicar a migration legada a um banco novo, rode o provisionamento novamente para conceder acesso às tabelas criadas.

O conflito esperado é `automotive` com proprietário de bootstrap. Tabelas `public.admin_users`, `public.admin_sessions`, `public.admin_login_limits` e `public.schema_migrations` continuam no banco existente. A fundação usa schemas separados e mantém a migration SQL 001 histórica. Um banco com proprietário incompatível ou schema reservado de outro papel interrompe o provisionamento. Investigue antes de prosseguir.

`/health` preserva a resposta de liveness. `/health/ready` testa as três conexões, retorna 503 se alguma falhar e inclui apenas o estado de cada banco. A saúde da API no Compose usa readiness. O estado do schema é aferido por `status`.

## Backup e restauração local

O backup gera um arquivo custom por banco. Use `umask 077` e um diretório fora do Git. A ferramenta usa o socket local do PostgreSQL no serviço selecionado. Dumps contêm dados e metadados, inclusive hashes caso o banco tenha contas. Restrinja acesso e retenção.

```bash
umask 077
mkdir -p backups
for db in platform_core automotive martial_arts; do
  dc exec -T postgres sh /opt/platform/backups/backup-db.sh "$db" > "backups/$db.dump"
done
dc --profile test up -d --wait postgres-test
dc --profile test exec -T postgres-test sh /opt/platform/backups/restore-db.sh core_restore_test < backups/platform_core.dump
```

Para ensaios, prefira arquivar bancos `_test` com fixtures usando `dc --profile test exec -T postgres-test`. Restaure somente arquivos gerados pela operação autorizada. O restore cria um banco novo com sufixo `_restore_test`, revoga PUBLIC e falha se o nome existir. O restore de conteúdo é transacional. Se falhar depois da criação, o destino permanece para inspeção. O ensaio restaura objetos e dados com `--no-owner --no-acl`. Papéis são provisionados à parte e o ensaio não reproduz permissões de origem. O procedimento de produção e a política de retenção ficam para etapa futura.

## Corte futuro da autenticação

GOAL 03 deve importar contas em rehearsal isolado por UUID, e-mail normalizado e PHC Argon2id, preservando nome, estado e timestamps. Detectar duplicidades de e-mail e UUID antes de escrever e reconciliar contagens e hashes de forma privada. Validar FKs, vínculo explícito à organização autorizada, perfil, login e desativação. Sessões só podem continuar quando origem, cookie, chave, hashes, UUID e expiração forem compatíveis; reautenticação programada é o caminho previsto quando alguma condição mudar. Nunca copiar a autorização legada para Martial Arts automaticamente.

Para o corte, manter snapshot, aplicação e tabelas anteriores disponíveis. Antes de liberar escritas no novo core, rollback pode reverter roteamento e exigir novo login. Após novas escritas, congelar mutações e reconciliar o delta antes de retornar. O GOAL 02 não importou contas nem ativou os novos schemas na autenticação.
