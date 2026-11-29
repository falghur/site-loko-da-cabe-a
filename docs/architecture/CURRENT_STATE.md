# GOAL 00 do monorepo — Auditoria do estado atual

Levantamento em 2026-11-26 sobre o worktree, que contém trabalho local ainda fora de `e02bfa6` (único commit no histórico local). Foram examinados AGENTS.md, README, status, roadmap histórico, arquitetura, segurança, decisão visual, fontes de assets e a implementação. Nenhum AGENTS.md complementar foi encontrado na árvore ativa. O status inicial já incluía alterações de configuração, lockfile, CSS, documentação e componentes, exclusões dos protótipos descartados e arquivos novos de catálogo, autenticação, SQL e testes. Esses trabalhos integram a baseline.

## Aplicação e rotas

| Ponto de entrada | Comportamento observado no código |
| --- | --- |
| `/` | Astro pré-gerado. Hero editorial, três destaques, diferenciais, institucional e rodapé. Preservar `#inicio`, `#veiculos`, `#diferenciais`, `#sobre`, `#contato` e `#conteudo` nos contextos aplicáveis. |
| `/veiculos` e `/veiculos/` | Catálogo pré-gerado, 12 exemplos identificados, disponibilidade, preço BRL em centavos e estado vazio. Rotas e variantes de barra devem ter comportamento verificado no cutover. Não há filtros, detalhes por veículo nem estoque real. |
| `/admin/login` | SSR, formulário com fallback sem JS, mostrar senha, estado de envio, desafio CSRF e retorno ao site. |
| `/admin` | SSR, painel autenticado com saudação, reserva para estoque e formulário de saída. Sem CRUD, gestão de mídia ou métricas comerciais. Anônimo redirecionado com 303. |
| POST `/api/admin/login` | Form URL-encoded, origem e desafio assinados, validação de campos e rate limit. Retorna 303 para o fluxo HTML ou JSON negociado com 200/401/429. Falhas de protocolo e dependência podem retornar 400/403/413/415/503. |
| POST `/api/admin/logout` | Sessão, origem e CSRF no middleware. Revoga no banco e limpa cookie, com 303 para `/admin/login?saiu=1`. O middleware usa 401 para API anônima após as verificações aplicáveis de CSRF e 403 para CSRF inválido. |

`SiteHeader`, `SiteFooter`, `VehicleCard`, `VehicleImagePlaceholder`, `BenefitCard` e `Icon` compõem a UI. `BaseLayout` fornece HTML pt-BR, título, descrição, favicon, preload seletivo e robots administrativo. `src/scripts/site.ts` trata menu e comportamento editorial, e `admin-login.ts` aprimora o formulário. O repositório de veículos em memória consome `src/data/vehicles.ts`; `src/utils/vehicle-catalog.ts` concentra formatação e helpers. Contatos, nome e estoque são demonstrativos. Não há API de catálogo, integração Instagram, negociação, leads operacionais ou produto Martial Arts.

## Runtime, persistência e dependências

- Aplicação única, npm com `package-lock.json`, Astro 7.4.13, adapter Node 11.1.14, TypeScript 6.0.3 strict, pg 8.23.1 e Argon2 0.45.2 no lockfile. Saída `dist/client` e `dist/server`. Sessões nativas do Astro desativadas. Sem workspace, React, NestJS, Drizzle, Compose ou CI do monorepo.
- `src/middleware.ts` protege o painel e API. `src/lib/admin-auth.ts` concentra operações parametrizadas de autenticação via pool preguiçoso de `src/lib/database.ts`. `admin-input.ts`, `password-hash.ts`, `environment.ts` e `security.ts` cuidam de validação, Argon2id, configuração, tokens e cookies.
- `db/migrations/001_admin_auth.sql` cria `admin_users` (UUID, e-mail normalizado, hash PHC, estado ativo, papel único admin e trigger de atualização), `admin_sessions` (UUID, FK, hashes, expiração e revogação) e `admin_login_limits` (HMAC, contagem e janelas). `scripts/migrate.mjs` mantém `schema_migrations`, checksum e advisory lock. `scripts/create-admin.mjs` provisiona por terminal sem eco. `scripts/database.mjs` fornece conexão aos CLIs e valida o sufixo do banco de testes.
- Variáveis declaradas ou usadas: `APP_ORIGIN`, `APP_SECRET`, `DATABASE_URL`, `DATABASE_SSL`, `TEST_DATABASE_URL`, `NODE_ENV`, `HOST` e `PORT`. Só foi encontrado `.env.example` no diretório raiz. Não houve acesso a banco preexistente, inventário de contas reais ou leitura de valores de segredos. O catálogo demonstrativo nunca depende dessas tabelas.
- Legado presente em `index.html`, `css/`, `js/`, `assets/`. É a implementação estática anterior e está fora do pipeline normal Astro. Cabe preservar até comparação e autorização de remoção. O relatório histórico permanece em [ARCHITECTURE.md](../ARCHITECTURE.md) e [SECURITY.md](../SECURITY.md).

## Design aprovado

A Direção 2 combina fundo `#f4f1eb`, tinta `#28272c`, acento `#905740`, neutros claros, superfícies escuras em fotografia/rodapé e estados semânticos de disponibilidade/erro. A fonte de verdade é `src/styles/global.css` com CSS custom properties, gradientes para mídia, bordas, sombras, foco, escala `--space-1` a `--space-16`, contêiner 1280 px, margem `clamp(22px, 6vw, 88px)`, ritmo de seção `clamp(82px, 9vw, 132px)` e controles de no mínimo 44 px. Georgia precede Times New Roman nos títulos; Aptos precede Segoe UI, Roboto e fallbacks no corpo. Não há dependência de webfonts no layout.

A homepage usa hero fotográfico, grade de veículos, faixa de diferenciais e seção institucional; catálogo reutiliza cabeçalho, rodapé e cards; login e dashboard usam superfícies claras, títulos serifados e formulários compactos. Media queries em 520/521, 600, 760 e 980/981 px, com transições de 180/320 ms e regras de movimento reduzido. Comparar capturas existentes em `docs/screenshots/` e validar 375, 768, 1024 e 1440 px, teclado, foco, contraste e estados antes da troca. As fotografias WebP Pexels são atmosféricas, com autoria e licença registradas; o SVG local do favicon é preexistente e a ilustração dos cards é inline do projeto. Preservar avisos demonstrativos, crédito e contexto de licenças. Huashu Design não estava disponível, e o mapeamento seguiu a documentação aprovada. [Design system](../DESIGN_SYSTEM.md) · [Assets](../ASSET_SOURCES.md)

## Segurança e riscos

| Nível | Evidência e impacto | Gate |
| --- | --- | --- |
| HIGH | A primeira tentativa de credencial inválida recebeu 403 na integração com banco real; a suíte não chegou ao login válido. Impacto em produção não estabelecido. | Diagnosticar no ambiente de teste e obter integração verde antes de substituir a autenticação. |
| HIGH | Papel único e ausência de organizações/vínculo por recurso no esquema legado. A extensão desse modelo a dois negócios permitiria autorização insuficiente. | Testar ações permitidas, negação padrão e isolamento/IDOR antes de introduzir dados ou rotas do outro negócio. |
| HIGH | Middleware lê formulário mutável completo para extrair CSRF antes de validar origem; login lê corpo completo se o tamanho declarado não ultrapassar o limite. O código da aplicação não estabelece uma cota efetiva de leitura nesses caminhos. | Limitar corpo, conexões e tempo no proxy e na API; checar origem antes do parse. |
| HIGH | Não há evidência de inventário de contas reais, backup restaurável ou plano operacional de corte aplicado. Perda de identidade durante migração teria impacto direto no acesso. | Backup externo com restauração ensaiada, reconciliação e caminho de retorno antes do corte. |
| MEDIUM | Rate limit depende do endereço observado pelo servidor; proxy sem configuração de confiança pode agregar clientes no mesmo bucket. Não há trilha administrativa de domínio. | Testar IP confiável da cadeia Caddy/API e registrar eventos com dados mínimos. |
| MEDIUM | Módulo de teste verifica sufixo e compara URL por string. URLs distintas podem apontar à mesma base; isso não demonstra isolamento. | Validar instância e banco efetivos em infraestrutura descartável antes de qualquer limpeza de teste. |
| MEDIUM | `APP_SECRET` participa da prova CSRF das sessões e da identificação de limites. Rotação/cookie em domínio novo afeta continuidade. | Aceitar reautenticação programada ou preservar compatibilidade sob condições documentadas. |
| LOW | Metadados básicos existem, com ausência de canonical, sitemap, robots.txt, Open Graph e dados estruturados. | Fechar SEO público após aprovação de domínios e dados comerciais. |

Não foi identificado risco CRITICAL demonstrado pela inspeção. Controles existentes incluem token aleatório com hash armazenado, sessões de oito horas revogáveis e desativação verificada no banco, Argon2id, cookies HttpOnly/SameSite e Secure em HTTPS, CSRF e checagem exata de origem, no-store e noindex nas páginas. Não há CORS com credenciais, upload, dados de alunos ou API multiempresa no legado. A configuração atual exige HTTPS e SSL PostgreSQL com certificado validado em produção.

## Ambiente e baseline executada

- `pwd`, `findmnt`, `uname`, `/etc/os-release`, `git --version`: projeto no ext4 do Ubuntu 24.04.5, WSL 2, Git 2.43.0. `node -v` não encontrou executável Linux; o npm do PATH chamou CMD do Windows e não suportou o caminho UNC. Não foi utilizado para validar a aplicação.
- `docker version`, `docker compose version`, `docker info`: CLI/Engine 29.9.3, Docker Desktop 4.100.1, Compose 5.7.1, 12 CPUs e cerca de 7,7 GiB de RAM. `df -h .`, `free -h`, `nproc`: 951 GiB livres no filesystem virtual, 5,6 GiB de RAM disponível, 2 GiB de swap. Espaço físico do SSD Windows não aferido por essa métrica.
- `docker ps -a`, `docker system df`, `ss -ltnH`: inicialmente sem containers ou volumes e sem listeners Linux em 4321, 5173, 3000, 5432, 80 ou 443. Verificar também conflitos no Windows antes de publicar portas. Depois da baseline ficaram três imagens em cache (1,027 GB), sem containers, volumes ou redes temporárias da auditoria.
- Instalação limpa em Node 26.13.1 Debian slim, npm 11.20.0 e cópia temporária de entradas do worktree, sem `.env` ou dependências do host. `npm ci --no-audit --no-fund` instalou 321 pacotes; emitiu aviso de política de scripts para Argon2. A função Argon2 executou no teste unitário.
- `npm run check`: 37 arquivos, 0 erros, 0 avisos, 0 sugestões. `npm run test:unit`: 6/6 (CSRF, origem, hashes, e-mail e Argon2id). `npm run build`: homepage e catálogo pré-gerados, runtime administrativo SSR. `npm run test:smoke`: passou para homepage e catálogo, tela de login, redirecionamento anônimo e rejeição de CSRF, sem banco.
- `npm run test:integration`: conexões isoladas em rede Docker dedicada, sem portas publicadas e PostgreSQL 18.7 em tmpfs; `psql` confirmou `goal00_test` antes da execução. SQL 001 aplicado e ledger verificado. A suíte passou pelos checks iniciais de tela e acesso anônimo ou com sessão inválida, mas abortou na primeira tentativa com senha incorreta (403, esperado 303, linha 158). A causa do 403 não foi confirmada. Login válido, persistência, expiração, revogação e rate limit ficaram sem evidência de aprovação nesta execução. Não há evidência de perda nem de alteração de dados preexistentes; somente o banco descartável foi usado.
- Sem script de lint separado ou suíte de navegador neste worktree. Capturas históricas servem como referência visual; responsividade e console em navegador não foram revalidados nesta auditoria. O smoke é HTTP, e a suíte de integração também é HTTP, com banco real.
