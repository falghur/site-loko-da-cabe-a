# Autenticação e autorização locais

A API NestJS usa `platform_core` para validar credenciais, emitir sessões e reavaliar vínculos a cada acesso. A interface Automotive continua em Astro, nas rotas `/admin/login`, `/admin`, `/api/admin/login` e `/api/admin/logout`. O seletor server-side `AUTOMOTIVE_AUTH_MODE` escolhe `legacy` ou `core`; uma falha no core retorna erro, sem tentar o legado.

## Contratos e sessão

Os endpoints privados `GET /auth/challenge`, `POST /auth/login`, `GET /auth/me`, `GET /auth/organizations`, `POST /auth/organization/select`, `GET /auth/automotive/{organizationId}` e `POST /auth/logout` estão descritos em `GET /openapi.json`. A ponte SSR usa uma chave de 256 bits em `AUTH_BRIDGE_KEY`, encaminha apenas os cookies da autenticação central e valida a origem exata nas mutações. A API verifica novamente origem e CSRF. As respostas trazem somente campos necessários e usam `no-store`. CORS com credenciais permanece desabilitado. A resposta Astro usa `Referrer-Policy: same-origin` para preservar a origem nos formulários nativos de logout sem enviar o referenciador a outra origem.

A autenticação central exige `APP_ORIGIN=http://automotive.localhost:4321` no Compose local. Navegação administrativa em `localhost:4321` redireciona ao host dedicado; homepage e catálogo conservam suas rotas. Use os outros aplicativos em `localhost` ou `127.0.0.1`, jamais no host reservado ao Automotive. Cookies são host-only, HttpOnly e SameSite=Lax na sessão ou Strict no desafio. O modo HTTPS emite Secure e prefixo `__Host-`. HTTP fica restrito à topologia local. Portas não separam cookies, por isso o host dedicado é obrigatório. A configuração da API recebe a mesma origem via Compose. A API está em `api:3000` na rede Docker. O navegador só envia credenciais ao Astro na própria origem.

Cada login emite token aleatório, retém somente SHA-256 do token e do CSRF vinculado e revoga a sessão anterior apresentada. Expiração absoluta de oito horas. Logout revoga a sessão e remove o cookie. Mudanças de estado ou senha revogam sessões do usuário. Mudanças de vínculo ou remoção de permissão invalidam sessões vinculadas. A API consulta usuário ativo, sessão, organização, vínculo ativo e permissão no momento da autorização. O limitador PostgreSQL usa chaves HMAC por conta e endereço, com janela de 15 minutos. Erros de credencial de conta inativa, inexistente ou senha incorreta têm a mesma resposta.

## Ponte de desenvolvimento do painel compartilhado

O Vite atende `http://admin.localhost:5173`. O proxy limita host, origem, método e caminhos, desabilita CORS e injeta a chave `ADMIN_AUTH_BRIDGE_KEY` no servidor. O NestJS valida a chave da ponte e a origem nas mutações, depois aplica o CSRF existente. No Compose, `ADMIN_PORT` configura a mesma origem nos dois processos. Os cookies do admin usam os nomes `platform_admin_auth_login` e `platform_admin_auth_session` no host `admin.localhost`, com Path=/, HttpOnly e SameSite Strict/Lax, respectivamente. O modo HTTP é exclusivo do desenvolvimento. A ponte SSR mantém sua configuração e seus cookies originais.

O painel consulta `/auth/me` e `/auth/organizations` e confirma a seleção com `/auth/organization/select`. O servidor revalida o vínculo. O menu Automotive usa `automotiveAccess`. O menu Martial Arts usa a classificação `kind` do vínculo ativo, retornada pela API. A classificação pode ser nula para organizações anteriores à migration 002. A ponte do admin encaminha apenas as seis rotas de sessão e organização que a SPA consome. A visão do módulo usa o contexto já retornado pela API.

## Organizações e papéis

| Designação | Autoridade |
| --- | --- |
| `member` | Identidade e seleção dos próprios vínculos ativos |
| `organization_admin` | Permissão `automotive.admin.access` dentro do vínculo ativo em organização do tipo Automotive |
| Administrador de plataforma | Atribuição explícita em `platform.platform_administrators`; não implica vínculo nem acesso a uma organização |

A ponte Astro usa a organização Automotive designada por `AUTOMOTIVE_AUTH_ORGANIZATION_ID`. Alterar um UUID enviado pelo cliente não concede acesso. Selecionar uma organização exige vínculo efetivo, com permissão novamente verificada nas operações protegidas. O papel runtime não pode escrever usuários, papéis ou vínculos. O operador usa o migrator restrito à base do core para os comandos de identidade.

## Operação e ensaio

Execute com a função `dc` do [README](../../README.md). Os comandos interativos pedem nome, e-mail e senha sem eco; use o UUID da organização autorizada. Separe segredos `AUTH_SECRET`, `AUTH_BRIDGE_KEY` e `APP_SECRET`.

```bash
dc run --rm db-tools --filter @platform/database migrate core
dc run --rm db-tools --filter @platform/database auth:provision organization "$ORG" automotive
dc run --rm db-tools --filter @platform/database auth:provision user "$ORG" organization_admin
dc run --rm db-tools --filter @platform/database auth:import --from-to automotive platform_core "$ORG" --dry-run
```

Use `--platform-admin` apenas para uma atribuição de plataforma explicitamente aprovada. Para migrar contas reais no ambiente local após autorização, backup e simulação, rode `auth:import` com `--apply` e a autorização de execução `dc run --rm -e AUTH_IMPORT_APPROVED=1 db-tools ...`. A importação usa uma leitura consistente da origem, transação única no destino, verificação de duplicidade e reconciliação por UUID, e-mail, hash PHC, estado e timestamps. Uma colisão cancela toda a transação. Reexecutar após interrupção só aceita registros reconciliados e já atribuídos à mesma organização. O comando registra apenas contagens. Suspenda alterações de identidade na origem entre o snapshot e a conferência final. As sessões antigas não são copiadas. Contas importadas solicitam novo login usando a senha existente.

Para validar bancos de teste, execute a preparação do README, depois:

```bash
dc run --rm db-test exec sh -ec 'pnpm build && pnpm --filter @platform/database auth:test'
dc --profile browser --profile test build auth-browser
dc --profile test run --rm auth-browser
```

A imagem opcional de Chromium tem o mesmo código e instala o navegador apenas para o ensaio. O roteiro passa pelo legado, importação simulada, conflito transacional, aplicação, reexecução, modo core, restart e retorno ao legado. Fontes do ensaio usam somente contas descartáveis e uma instância separada.

## Cutover e rollback

Faça o cutover somente após reconciliar contagens com a origem e validar login, organização, escopo, segurança e fallback operacional. Em `.env`, configure o UUID aprovado, origem dedicada, segredos e `AUTOMOTIVE_AUTH_MODE=core`. Recrie os dois serviços com `dc up -d --force-recreate --wait api automotive-web`. Faça login no host dedicado e valide as rotas protegidas e logout.

Para rollback, suspenda provisionamento e alterações de identidade, volte a `AUTOMOTIVE_AUTH_MODE=legacy` e restaure a origem operacional legada. Recrie API e Astro. O cookie do core tem nome e host diferentes e o legado não o aceita. Rotacione `APP_SECRET` ao retornar para exigir novo login e evitar que sessões legadas antigas voltem a valer. Preserve tabelas e ledgers; qualquer conta criada somente no core durante a janela exige reconciliação explícita antes de depender do legado. Nenhum volume ou banco real é restaurado neste procedimento.


## Permissões no painel de estoque

Cada vínculo Automotive informa as chaves de permissão concedidas em `/auth/me` e `/auth/organizations`. O painel usa essa projeção para navegação e ações. A API confere as permissões atuais no core a cada requisição. O proxy Vite permite uma lista explícita de caminhos e métodos do estoque. Os métodos de escrita seguem origem e CSRF da ponte compartilhada.

O provisionador interativo oferece `inventory-role reader|manager|supervisor` para tarefas de estoque e `automotive-role owner` para administração completa Automotive. O template owner é exclusivamente Automotive e inclui as permissões registradas no catálogo; sua atribuição permanece uma ação explícita pelo painel de Usuários e acessos ou pela CLI autorizada. [Procedimento local](../../README.md#gerenciar-estoque-pelo-painel)

`automotive.settings.read/manage` e `automotive.leads.read/manage` continuam fora dos papéis de estoque. A leitura do Radar e das configurações do WhatsApp exige `automotive.leads.read`; editar interessados e gerenciar fila/avisos exige `automotive.leads.manage`; salvar configurações exige `automotive.settings.manage`. A administração completa inclui essas chaves apenas no papel dedicado `automotive_owner`. `role-permission PAPEL PERMISSÃO` continua disponível para concessões individuais deliberadas e afeta todas as memberships do papel escolhido.
