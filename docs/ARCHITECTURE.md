# Arquitetura da aplicação

Registro do GOAL 03 legado. Desde o GOAL 01 do monorepo, os caminhos da aplicação são relativos a `apps/automotive-web/`. Consulte o [README](../README.md) para executar o ambiente atual e o [status](PROJECT_STATUS.md) para a validação recente.

## Runtime e rotas

- Astro usa o adapter oficial `@astrojs/node` em modo standalone (`output: "server"`).
- O recurso de sessões genérico do Astro está desativado (`session: false`); autenticação usa somente as sessões próprias em PostgreSQL descritas abaixo.
- Homepage e catálogo declaram `prerender = true`; continuam saindo como HTML público estático para preservar carregamento e SEO.
- `/admin/login`, `/admin` e `/api/admin/*` são renderizados/processados sob demanda no Node.
- `src/middleware.ts` protege centralmente o espaço `/admin/*` e a API administrativa. A validação de sessão e autorização ocorre no servidor.
- O build gera páginas em `dist/client/` e runtime SSR em `dist/server/`; `npm run start` inicia o runtime Node.

## Separação de responsabilidades

- `src/lib/database.ts`: cria e compartilha o pool PostgreSQL da aplicação. A conexão é aberta sob demanda, usa limite de conexões/timeout e não registra URL, senha ou parâmetros de login.
- `src/lib/admin-auth.ts`: consultas parametrizadas para usuários, tentativas, sessões, revogação e verificação Argon2id.
- `src/lib/security.ts`: tokens aleatórios, hashes, CSRF, comparação em tempo constante e serialização de cookies.
- `src/lib/environment.ts`: valida origem pública, segredo e requisitos HTTPS.
- `db/migrations/`: esquema PostgreSQL versionado. `scripts/migrate.mjs` verifica checksums e serializa mudanças com advisory lock.
- `src/data/vehicles.ts` e `src/repositories/vehicle-repository.ts`: continuam locais e demonstrativos. Não são lidos pelo painel nem movidos para o banco nesta etapa.
- Componentes e páginas de UI não executam SQL diretamente. As rotas chamam os módulos de domínio.

## Esquema inicial

`001_admin_auth.sql` cria:

- `admin_users`: UUID, nome, e-mail normalizado e único, hash PHC Argon2id, função `admin`, estado ativo e timestamps.
- `admin_sessions`: UUID da sessão, referência ao usuário, hashes de token de sessão e CSRF, expiração, criação e revogação; índices para usuário ativo e expiração.
- `admin_login_limits`: identificadores HMAC opacos, janela, tentativas e bloqueio temporário; registros antigos são limpos em lotes.
- `schema_migrations`: ledger criado pelo runner com versão, nome, checksum e data de aplicação.

## Configuração e comandos

1. Instale Node.js `>=22.23.4`, npm e PostgreSQL 16 ou superior (a série 18 é a referência recomendada do projeto).
2. Copie `.env.example` para `.env`; configure `APP_ORIGIN`, `APP_SECRET`, `DATABASE_URL` e o modo SSL apropriado.
3. Execute `npm run db:migrate` para aplicar migrations.
4. Execute `npm run admin:create` em um terminal interativo. Nome e e-mail são solicitados; a senha é lida sem eco e armazenada somente como hash Argon2id.
5. Execute `npm run dev`, ou `npm run build` e `npm run start` para o runtime compilado.

O repositório não cria bancos, papéis ou serviços PostgreSQL por conta própria. Docker não estava disponível durante GOAL 03, portanto não foi adicionado um Compose não testado. PostgreSQL 18.7 é uma release estável suportada em 25/11/2026; verifique atualizações de segurança antes de provisionar uma instância ([política de versões](https://www.postgresql.org/support/versioning/), [release 18.7](https://www.postgresql.org/docs/release/18.7/)).

## Testes de integração

`npm run test:integration` exige build atualizado e `TEST_DATABASE_URL` para um banco isolado cujo nome termine em `_test`, distinto de `DATABASE_URL`. O teste aplica migrations e remove os registros administrativos antes/depois dos cenários. Nunca executar contra produção. A suíte de integração e a migration real permanecem pendentes até existir PostgreSQL acessível.

## Dependências adicionadas

- `@astrojs/node@11.1.14`: adapter oficial Node compatível com o Astro instalado; habilita rotas SSR e endpoints on-demand.
- `pg@8.23.1`: driver PostgreSQL com pool, queries parametrizadas e API direta; reduz a camada de abstração e aceita substituir repositórios por fonte remota futuramente.
- `@types/pg@8.23.1` (dependência de desenvolvimento): tipos para manter o acesso ao banco verificado pelo TypeScript strict, sem enviar pacote de tipos ao runtime.
- `argon2@0.45.2`: binding mantido para Argon2id, PHC e verificação de senha. A versão `0.45.1` foi substituída antes de uso por alerta do próprio npm sobre hashes inválidos.
- Scripts de migrations, CLI e testes usam módulos nativos do Node; não foi adicionada uma ferramenta adicional de migrations, ORM ou framework de autenticação.

Referências técnicas: [adapter oficial Node do Astro](https://docs.astro.build/en/guides/integrations-guide/node/), [renderização sob demanda e pré-geração por rota](https://docs.astro.build/en/guides/on-demand-rendering/), [node-postgres: pooling](https://node-postgres.com/features/pooling), [node-postgres: queries parametrizadas](https://node-postgres.com/features/queries), [node-argon2](https://github.com/ranisalt/node-argon2).
