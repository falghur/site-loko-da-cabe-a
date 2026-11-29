# Arquitetura-alvo do monorepo

Proposta para migração incremental. Consulte [estado atual](CURRENT_STATE.md) para o que existe e [plano](MIGRATION_PLAN.md) para as condições de corte.

## Base local implementada no GOAL 02

O Compose de desenvolvimento hospeda `platform_core`, `automotive` e `martial_arts` em uma instância PostgreSQL 18.7. `packages/database` é server-only com schemas Drizzle, pools independentes e migrations versionadas. Nest preserva liveness e verifica os três bancos em readiness. As tabelas e a autenticação legadas permanecem no Automotive. O perfil de teste usa rede e instância descartáveis separadas. [Operação, permissões e backup](DATABASE_OPERATIONS.md)

## Autenticação central local

NestJS valida credenciais e sessões no core. Os vínculos ativos têm papel por organização e a autorização Automotive requer a permissão específica e a classificação de negócio. O Astro mantém as rotas e o visual e usa uma ponte SSR no modo central. A SPA atende em `admin.localhost` e usa uma ponte Vite de mesma origem, com chave e cookies próprios. A importação é explícita e conserva o legado para rollback. [Autenticação](AUTHENTICATION.md)

## Limites e build

| Destino | Responsabilidade |
| --- | --- |
| `apps/automotive-web` | Astro + adapter Node, React Islands quando justificadas e TS strict. Institucional estático, catálogo/detalhe SSR quando estoque publicado exigir atualização imediata. |
| `apps/martial-arts-web` | Astro com institucional estático, ilhas para formulários aprovados e SSR somente quando necessário. Identidade e conteúdo próprios. |
| `apps/admin` | SPA React/Vite com seleção de organização, navegação por permissão e preferência de tema. Usa TanStack Query para a sessão. Table e React Hook Form ficam reservados para tabelas e formulários complexos. |
| `apps/api` | Monólito modular NestJS/Fastify, REST, OpenAPI e PostgreSQL. Dependências de domínio somente via core ou interfaces públicas aprovadas. |
| `packages/ui`, `packages/design-tokens` | Primitivas acessíveis React/shadcn/ui e Tailwind com tokens semânticos. Tema Automotive deriva da Direção 2. Tema Martial Arts depende de aprovação específica. |
| `packages/contracts`, `packages/api-client` | DTOs públicos, Zod, respostas de erro e cliente tipado. Consumíveis por web, admin e API, sem DB, entidades privadas ou segredos. |
| `packages/database` | Conexões, Drizzle e migrations SQL por banco, apenas server-side. Acesso de domínio por repositórios. |
| `packages/eslint-config`, `packages/tsconfig` | Regras comuns e TS strict, variantes web e servidor. Analisar dependências de fronteira no CI. |

Aplicações importam pacotes via exports declarados; pacotes não importam apps; módulos não importam internals do outro negócio. pnpm workspace com versões fixadas, um lockfile e dependências internas explícitas. Turborepo orquestra lint, check, testes e build com ordem pelo grafo, outputs por aplicação e cache sem segredos. Instalação congelada no CI; Vitest para unidade e integração compatível, Playwright para fluxos e regressão visual.

## API e segurança

O core abriga auth, organizations, permissions, storage e audit. Os módulos Automotive incluem vehicles e, quando aprovados, inventory, social-links e leads. Martial Arts tem students, instructors, modalities, classes e enrollments conforme os GOALs autorizados. A autenticação usa o core. O estoque operacional está no banco Automotive e expõe API administrativa e pública no NestJS. O catálogo público Astro continua com sua fonte demonstrativa até a etapa de integração. [Estoque Automotive](../requirements/AUTOMOTIVE_INVENTORY.md)

Controllers recebem DTOs validados e delegam. Services aplicam regras, guards resolvem usuário/organização/permissão e repositórios limitam consultas ao escopo autorizado. Zod em contratos compartilháveis e OpenAPI publicado a partir dos DTOs para consumo e testes. Filtros de exceção produzem erros estáveis com identificador de correlação, mensagem em pt-BR e detalhes controlados. Preservar contratos de login/logout na transição, incluindo formulário e resposta JSON. Sessões revogáveis, Argon2id, proteção de origem/CSRF, cookies HttpOnly/Secure/SameSite e expiração; rate limit por conta e IP confiável, limites de corpo e timeout antes de parsing. Rejeitar por padrão e verificar organização, ação e recurso a cada operação, com testes cross-org e IDOR. Auditar mutações e eventos sensíveis com ator, organização, recurso, resultado e horário, sem conteúdo pessoal ou segredos.

Caddy roteia frontend e prefixo necessário da API pela mesma origem em cada domínio, com cookies host-only no admin. Sites públicos acessam leitura pública sem credencial administrativa. Se acesso cross-origin for indispensável, allowlist exata e revisão explícita de cookies/CSRF; não habilitar credenciais com origem curinga. Headers e noindex para admin, cache privado desabilitado e logs sem tokens. Domínios, política de retenção e acesso a dados de menores são decisões pendentes. Minimizar dados de aluno/responsável, definir finalidade, retenção, exclusão e atendimento de direitos, limitar permissões e visibilidade e revisar LGPD com o responsável antes da coleta.

Storage por interface, local/compatível com S3 no desenvolvimento e R2 em produção. Upload futuro com autorização por recurso, cota, tamanho, tipo real, nomes controlados, quarentena quando aplicável e entrega privada mediante autorização. Projeções públicas explícitas e publicação controlada.

## PostgreSQL e implantação

Uma instância PostgreSQL com `platform_core` (identidade/vínculos/roles/sessões), `automotive` (veículos e relações do domínio) e `martial_arts` (dados da escola). Pool e credenciais separadas, acesso ao banco próprio. Provisionador cria bancos/papéis; papel executor da aplicação tem somente DML exigido, migrator tem DDL restrito ao seu banco, sem privilégios globais durante a operação normal. Bancos de teste isolados com sufixo `_test`. Drizzle com SQL versionado, revisado e mantido por banco. Transações locais, referências UUID explícitas e reconciliação de vínculos no aplicativo; detalhes no [plano de migração](MIGRATION_PLAN.md).

VPS Linux única com Caddy nas portas 80/443, rede frontal para Caddy, sites e API, rede interna de dados para API e PostgreSQL, e saída controlada ao R2. Admin compilado servido pelo Caddy com fallback SPA depois das rotas API; assets com cache e admin autenticado sem cache de dados privados. Expor PostgreSQL apenas na rede de dados. HTTPS com certificados persistentes e domínios independentes conforme aprovação; verificar configuração do Cloudflare e cadeia de IPs confiável. TLS de banco em produção preservado com CA configurada. Health checks de API (liveness e readiness com dependências), sites, Caddy e PostgreSQL. Volumes persistentes de PG e Caddy; backups externos cifrados, retenção definida, restauração ensaiada e logs estruturados com rotação. SSH administrado separadamente pelas regras da VPS.

`infra/docker/` mantém Dockerfiles multi-stage com usuário sem root quando viável e versões fixadas; `infra/postgres/` bootstrap idempotente sem credenciais versionadas, `infra/caddy/` proxy, `infra/scripts/` comandos de operação, `infra/backups/` scripts/runbooks. Compose comum + overlays dev/prod usam nome de projeto consistente. Em dev, bootstrap via Docker/Compose/Git, bind mounts no ext4, hot reload, volume Linux compartilhado para store pnpm e volumes de dependências por necessidade, PostgreSQL persistente e portas de dev preferencialmente em loopback. Em produção, nenhuma montagem do código-fonte; GitHub Actions valida e constrói imagens/pacote do admin com identificação imutável no GHCR. Usar contexto com dockerignore, cache por lockfile e base compartilhada para caber no SSD. Atualização manual autorizada com backup, checks e versão anterior disponível; nenhum deployment automático. Fixar versões/digests suportados no GOAL da fundação/produção conforme compatibilidade aferida.

## SEO e links sociais

Manter URLs, âncoras, semântica, metadados e variantes verificadas de barra. Após aprovação dos domínios, definir canonical por origem, sitemap só com URLs públicas publicadas, robots.txt por site, Open Graph e metadados dinâmicos no SSR. Dados estruturados e SEO local somente com nome, endereço, horários e dados comerciais verificados. Preservar WebP e preload apropriado, servir tamanhos responsivos com dimensões, lazy load abaixo da primeira dobra e medir LCP, INP e CLS antes do corte. Administração mantém noindex e autorização.

Associação manual futura no domínio Automotive. Registro relacional com ID, FK de veículo, plataforma Instagram, tipo publicação/Reel, URL HTTPS, título opcional, ordem e timestamps de criação/atualização. Validar hostname por allowlist exata e tipo/caminho no servidor, ordenar consistentemente e conferir autorização do veículo e do conteúdo para exibir. Links externos usam `rel="noopener noreferrer"`. O fluxo não pressupõe consulta externa, embeds, API Meta, scraping, sincronização ou webhooks.
