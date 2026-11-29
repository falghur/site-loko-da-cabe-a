# Estado do projeto

## Correções de contato e cadastros Martial Arts

- O painel e a solicitação pública aceitam telefone brasileiro com DDD em formatos usuais. A API normaliza para o formato internacional antes de persistir.
- Novas modalidades sugerem o slug com base no nome. A API detalha erros nos formulários de conteúdo e informa slug duplicado. Modalidades e professores selecionam fotos publicadas da galeria, com miniatura. Graduações oferecem cores de faixa predefinidas e seleção personalizada.
- A solicitação pública verifica a origem do site Martial Arts e a chave da ponte, sem depender do modo de login Automotive. A verificação HTTP local retornou 201 para telefone com DDD em uma requisição sem persistência, 400 para telefone inválido e 403 para origem incorreta.
- A base de e-mail contém contrato de transporte e prévia fictícia, sem adapter, agendamento ou envio ativo. Catálogo de itens por modalidade com solicitação de interesse é uma proposta futura.

## Revisão do smoke Martial Arts e navegação do painel

- A Visão geral mostra os módulos disponíveis e a barra lateral expande o módulo ativo. O seletor de módulo saiu da barra superior.
- Configurações da escola ganhou agrupamento, campos obrigatórios identificados, validação e grade semanal com múltiplos períodos. Os horários legados em texto continuam disponíveis até a troca explícita. Modalidades e professores receberam instruções de preenchimento.
- As listas principais do Martial Arts usam tabelas responsivas com ações explícitas. Os formulários antes exibidos em acordeões abrem em diálogos.
- A migration Martial Arts 016 adicionou mensagem inicial opcional de WhatsApp. O teste de conteúdo verificou gravação, preservação quando omitida e remoção explícita no PostgreSQL isolado. A migration foi aplicada no teste e no ambiente local.
- Check e build do painel, API e site passaram. Chromium confirmou Visão geral, troca para Martial Arts, rejeição de horário inválido e diálogos em desktop e celular. A renderização da tabela de alunos usou resposta simulada porque o banco local estava vazio. O contato público respondeu HTTP 200.
- Lembretes por e-mail, eventos públicos e portal do aluno são propostas para avaliação futura.

## Gestão de usuários, histórico e smoke Martial Arts

- O painel permite ao administrador da plataforma criar contas, vincular contas existentes e alterar perfil ou acesso por empresa. A migration core 008 audita as alterações. Automotive ganhou perfis de cadastro de veículos e edição de links do Instagram.
- A ficha de veículo mostra o autor dos eventos. O smoke local recebeu vínculo de gestão na organização Martial Arts Smoke usando a conta Automotive existente. A escola foi configurada no site local. A conta de gestão da plataforma foi provisionada separadamente pela CLI.
- Checks e builds da API e do painel passaram. A migration 008 e a integração de banco passaram no cluster isolado antes da aplicação local. Um ensaio transacional no banco de teste verificou criação, vínculo, mudança de acesso, auditoria e revogação, com rejeição de conta comum e papel incompatível.
- Chromium confirmou troca de módulos, dashboard Martial Arts, autoria e HTTP 403 para conta comum na gestão. A API local de gestão respondeu HTTP 200 com a conta administrativa. O salvamento pela interface não foi ensaiado no banco de desenvolvimento.

## Largura das telas Automotive e barra superior

- As telas do módulo Automotive usam a largura disponível no painel. A barra superior diferencia o seletor de módulo, os controles de navegação e a conta, com apresentação compacta no celular.
- Check e build do painel passaram. Chromium autenticado validou estoque, marcas, modelos e equipamentos em 1920, 390 e 320 px sem rolagem horizontal da página. Também verificou navegação móvel, menu da conta e alternância de tema.

## Largura do estoque e duplicação de veículo

- A listagem usa a largura disponível do painel e mantém os cartões em telas estreitas.
- A ação Duplicar abre um cadastro preenchido pela ficha autorizada do veículo e gera novos identificadores quando marca e modelo estão disponíveis. A cópia é salva como rascunho pelo fluxo existente. Placa, fotos, links, destaque e situação comercial não são copiados.
- Check e build do painel passaram. Chromium autenticado validou a listagem em 1920 px e 390 px, o preenchimento do novo cadastro e a abertura após recarregar. Nenhum rascunho foi gravado nessa verificação.

## Seletor de marca no catálogo Automotive

- O filtro de marca usa um seletor com as marcas do estoque publicado e a opção Todas. Check, build e verificação HTTP do catálogo com uma marca selecionada passaram.

## Seletores no cadastro e filtro de carroceria

- Ano de fabricação e ano-modelo usam listas atualizadas pelo calendário. Cor e carroceria aceitam opções comuns e preenchimento personalizado.
- O catálogo filtra por tipos de carroceria padronizados. O texto cadastrado continua restrito ao painel.
- A checagem HTTP confirmou a seleção do filtro no catálogo. Os registros locais consultados não tinham carroceria reconhecida, então ainda falta conferir um resultado positivo no smoke de navegador.

## Melhorias no cadastro e no catálogo Automotive

- Sugestões de slug e código de estoque ao selecionar marca e modelo, pistas nos filtros e limite de ano recalculado na validação.
- O catálogo sugere marcas do estoque publicado. Carroceria permanece interna. A ficha oferece reexibição de veículo oculto preservando o estado comercial.
- A verificação HTTP local confirmou duas marcas no catálogo e ausência de valores de carroceria nas duas fichas públicas consultadas. A interação de cadastro e reexibição ainda precisa de smoke em navegador.

## Correção do Compose local

- `docker compose up` carrega as credenciais internas por serviço. A API recebe apenas senhas runtime de desenvolvimento. Migrations e testes usam arquivos separados.
- O setup reaproveita os valores do antigo `.env.internal` sem alterar senhas no PostgreSQL.

## Ajustes do smoke Automotive

- O painel seleciona o módulo na barra superior. A troca usa os vínculos autorizados da sessão e mantém o escopo existente na API e nos bancos.
- A ficha identifica campos necessários para publicação, explica o slug, formata o preço em BRL e mostra requisitos pendentes. A listagem oferece ações explícitas de abrir ficha e editar. A galeria pública ganhou controles com texto e gesto horizontal.
- Checks e builds de Admin e Automotive Web passaram. Cinco testes unitários do painel, oito do site e o smoke HTTP passaram. O build do painel sinalizou um chunk maior que 500 kB. A interação em navegador e a troca com uma conta vinculada aos dois módulos ainda precisam de validação.

## Operação local — Acesso às bases e configuração inicial

- O login administrativo do PostgreSQL abre o schema `platform` nas três bases da stack local. As tabelas legadas do Automotive continuam no schema `public`.
- O bootstrap gera credenciais independentes em um `.env` novo e preserva arquivos existentes.
- Validação: sintaxe Bash, configuração Compose com um arquivo gerado (permissão 600) e novas conexões ao PostgreSQL local confirmaram 10, 17 e 36 tabelas em `platform` nos bancos core, Automotive e Martial Arts, respectivamente.

- As 12 senhas runtime/migrator foram movidas para `.env.internal` com os valores existentes. As demais chaves do `.env` e do exemplo foram agrupadas por função. O atalho local do Compose carrega ambos os arquivos. A configuração Compose e os status de migrations de desenvolvimento e teste passaram.

## GOAL 00 — Fundação do projeto

- **Status:** concluído em 2026-11-23.
- **Escopo:** regras permanentes, documentação inicial e estrutura estática sem recursos comerciais.

## GOAL 01 — Homepage demonstrativa

- **Status:** concluído em 2026-11-23.
- **Escopo:** homepage responsiva com nome Prime Motors provisório; navegação, hero, três veículos demonstrativos, diferenciais, apresentação institucional e rodapé.
- **Nota:** a implementação original foi preservada nos arquivos legados durante a migração para Astro.

## GOAL 01.1 — Migração Astro e identidade visual

- **Status:** concluído em 2026-11-25, após a aprovação da Direção 2.
- **Stack:** Astro 7.4.13, TypeScript 6.0.3 em configuração strict, Node.js 26.13.1 LTS; saída estática em `dist/`.
- **Arquitetura:** página Astro, layout, componentes, dados e tipos em `src/`; imagens servidas de `public/`. Nenhum backend, banco de dados ou recurso comercial foi adicionado.
- **Direção final:** composição da Direção 2 aplicada à homepage Astro; títulos serifados ampliados com espaçamento mais aberto; imagens com mais detalhe e atmosfera; cards com maior presença, preservando superfícies claras e conteúdo demonstrativo.
- **Design system:** `docs/DESIGN_SYSTEM.md` atualizado com cores, tipografia, sombras e regras da direção final.
- **Validação:** `npm run check` passou com 0 erros, avisos ou dicas; `npm run build` concluiu com sucesso e gerou `dist/index.html`. A revisão no Edge em 375, 390, 768, 1024 e 1440 px não encontrou rolagem horizontal; títulos e imagens couberam nas áreas previstas.
- **Screenshots finais:** página completa (`homepage-final-desktop.png`, `homepage-final-mobile.png`), primeiras telas (`homepage-final-hero-desktop.png`, `homepage-final-hero-mobile.png`) e seção de veículos (`homepage-final-vehicles-desktop.png`, `homepage-final-vehicles-mobile.png`) em `docs/screenshots/`.
- **Identidade:** a Direção 2 foi aprovada e é o padrão visual definitivo. A consolidação documental e a limpeza de protótipos foram registradas no GOAL 02.1.
- **Comandos para executar em uma instalação nova:** `npm install` e `npm run dev`.

## GOAL 02 — Catálogo público de veículos

- **Status:** concluído em 2026-11-25.
- **Escopo:** rota estática `/veiculos`, 12 veículos inteiramente fictícios autorizados para demonstração, cards compartilhados com a homepage e estados de catálogo com conteúdo ou vazio.
- **Modelagem:** `Vehicle` em TypeScript strict; preços inteiros em centavos por meio do tipo `PriceInCents`; enums de categoria, combustível, transmissão e disponibilidade.
- **Arquitetura:** fixtures em `src/data/vehicles.ts`; contrato e adaptador local em `src/repositories/vehicle-repository.ts`; formatação monetária e condição de lista em `src/utils/vehicle-catalog.ts`; apresentação compartilhada em `src/components/VehicleCard.astro`. A página não acessa fixtures diretamente.
- **Demonstração e imagens:** nomes, especificações, preços e estados são fictícios e identificados na interface. Como não havia fotos autorizadas para esses veículos, os cards usam ilustrações vetoriais SVG locais com indicação explícita de fotografia pendente. As fotos Pexels mantidas no hero são atmosféricas e não representam o catálogo; fontes e licença estão em `docs/ASSET_SOURCES.md`.
- **Direção visual:** preservada a identidade aprovada da Direção 2; catálogo responsivo com cabeçalho e rodapé compartilhados, contador, grid reutilizável e estado vazio. Não foram criados detalhes individuais, filtros, backend, API ou banco de dados.
- **Validação:** `npm run check` e `npm run build` passaram. No Edge, `/` e `/veiculos/` foram verificadas em 375, 768, 1024 e 1440 px: sem overflow horizontal, links de âncora locais quebrados ou erros de console. A rota retornou HTTP 200; menu mobile abre, fecha com Escape e devolve foco; os 12 cards, os três estados, preços BRL e o helper do estado vazio foram verificados.
- **Screenshots:** homepage e catálogo completos em desktop (1440 px) e mobile (375 px), em `docs/screenshots/`.
- **Sem alterações remotas:** não houve commit, push, merge ou deploy.

## GOAL 02.1 — Consolidação da identidade visual

- **Status:** concluído em 2026-11-25.
- **Decisão:** a Direção 2 é o padrão visual obrigatório para o projeto; as direções 1 e 3 foram descartadas. Novas identidades não devem ser propostas sem solicitação explícita da proprietária.
- **Limpeza:** removidos protótipos HTML/CSS, documentos de comparação, capturas das propostas e assets usados somente pelas demonstrações. Preservados os arquivos legados `index.html`, `css/`, `js/` e `assets/`, além da homepage, do catálogo, dos componentes ativos, dos assets usados e das capturas de produção.
- **Licenças:** fontes dos dois WebP Pexels ativos e a nota sobre o SVG preexistente foram mantidas em `docs/ASSET_SOURCES.md`.
- **Padronização:** tokens de cor, tipografia, espaçamento, superfície, foco, movimento, sombras, botões e campos estão centralizados em `src/styles/global.css`. `docs/DESIGN_SYSTEM.md` define padrões reutilizáveis para catálogo, detalhes, login administrativo, dashboard, formulários, mídia, tabelas, modais e estados.
- **Regra permanente:** `AGENTS.md` determina aderência à Direção 2, uso de Huashu Design dentro do sistema e ausência de novas propostas sem solicitação explícita.
- **Validação:** `npm run check`, `npm run build`, inspeção de referências e rotas, e comparação visual da homepage e do catálogo foram realizados após a limpeza.
- **Sem alterações remotas:** não houve commit, push, merge ou deploy.

## GOAL 03 — Backend, PostgreSQL e autenticação administrativa

- **Status:** implementação local concluída em 2026-11-25; validação ponta a ponta pendente por indisponibilidade de PostgreSQL no ambiente.
- **Runtime:** adapter oficial `@astrojs/node@11.1.14` em modo standalone e Astro com `output: "server"`. Homepage e catálogo mantêm `prerender = true`; páginas administrativas e endpoints são SSR. Saída pública permanece em `dist/client/`, runtime em `dist/server/`.
- **Modelo e migrations:** `admin_users`, `admin_sessions` e `admin_login_limits` em `db/migrations/001_admin_auth.sql`; ledger/checksum e advisory lock em `scripts/migrate.mjs`. E-mail armazenado normalizado e único; sessões e tentativas recebem índices.
- **Segurança:** `pg@8.23.1` acessado por pool centralizado e SQL parametrizado; Argon2id em `argon2@0.45.2` (19.456 KiB, 2 passagens, paralelismo 1); tokens de sessão de 256 bits com somente SHA-256 armazenado; sessões absolutas de 8 horas; cookie HttpOnly/SameSite, Secure e prefixo `__Host-` em HTTPS; CSRF assinado e associado à sessão; rate limit persistente de 10 chamadas por janela de 15 minutos por e-mail/IP; mensagens de credencial genéricas; rotas protegidas no middleware.
- **CLI e configuração:** `scripts/create-admin.mjs` solicita senha sem eco, aplica validação e insere somente hash; sem conta padrão ou cadastro público. `.env.example` não tem credenciais; `.gitignore` já protege `.env` e arquivos locais de ambiente.
- **Interface:** `/admin/login`, `/admin` e POST `/api/admin/login`/`logout`; login com mostrar/ocultar senha, estado de envio, erros anunciáveis e fallback sem JavaScript; dashboard com saudação e reserva explícita para estoque, sem dados fictícios. Superfícies, títulos e controles seguem a Direção 2 e tokens existentes.
- **Dependências justificadas:** adapter oficial para SSR Node; `pg` para pool e queries parametrizadas; `@types/pg` para TypeScript strict; `argon2` para Argon2id/PHC. A versão `argon2@0.45.1` alertada pelo npm foi substituída pela `0.45.2` corrigida antes do uso.
- **Validação concluída:** `npm run check` passou sem erros, avisos ou hints; `npm run build` concluiu, gerando homepage e catálogo estáticos e servidor SSR; `npm run test:unit` passou com 6 testes de CSRF, hashes, origem, validação de e-mail e Argon2id; `npm run test:smoke` passou para homepage, catálogo, login SSR, bloqueio anônimo e CSRF inicial, sem acesso ao banco.
- **Bloqueio de infraestrutura:** não há `psql`, `pg_isready`, serviço PostgreSQL, processo ou listener em `127.0.0.1:5432`; Docker também não está instalado/disponível. Não foram aplicadas migrations, criadas contas ou simulados testes de login, sessão persistente, rate limit ou revogação no banco. Compose não foi preparado porque Docker estava indisponível.
- **Pendências obrigatórias:** disponibilizar PostgreSQL isolado (recomendado PostgreSQL 18), configurar `TEST_DATABASE_URL` para banco separado terminando em `_test`, executar `npm run test:integration` e verificar login/logout, rate limit e persistência com banco real. A revisão visual automatizada e screenshots não foram possíveis: o Edge instalado encerrou em modo headless com falha de GPU/acesso (0x80070005) antes de capturar uma página; overflow e console permanecem sem validação de navegador. Não criar `.env` nem credenciais neste ambiente.
- **Sem alterações remotas:** sem commit, push, merge ou deploy.

## Próxima etapa

Não iniciar outro GOAL sem solicitação explícita. Filtros, detalhes individuais, negociação, gestão de estoque, upload, recuperação de senha e publicação continuam fora do escopo desta entrega.

## Fora do escopo

Estoque operacional, filtros avançados, páginas individuais, negociação, CRUD administrativo, upload, recuperação de senha por e-mail, API de veículos e publicação não foram implementados.

## GOAL 00 do monorepo — Auditoria de migração

- **Status:** auditoria concluída em 2026-11-26. Escopo documental, com baseline em contêineres descartáveis.
- **Estado:** Astro/npm com homepage e catálogo demonstrativo pré-gerados, autenticação administrativa em SSR e schema PostgreSQL legado. Direção 2 preservada. A arquitetura-alvo ainda está em planejamento.
- **Validação atual:** Docker e Compose funcionaram no WSL. Check, 6 testes unitários, build e smoke HTTP passaram. PostgreSQL 18.7 isolado aplicou a migration 001. A integração parou no primeiro login com senha incorreta (403, esperado 303). Fluxos autenticados posteriores e verificação em navegador ficaram pendentes.
- **Entrega:** [inventário e riscos](architecture/CURRENT_STATE.md), [arquitetura-alvo](architecture/TARGET_ARCHITECTURE.md), [plano](architecture/MIGRATION_PLAN.md) e [roadmap incremental](roadmap/ROADMAP.md).
- **Próxima etapa proposta:** fundação do monorepo com Compose, após autorização. Corrigir e revalidar autenticação antes de qualquer corte. Trabalhos locais e dados preexistentes foram preservados.

## GOAL 01 do monorepo — Fundação e Docker

- **Status:** concluído em 2026-11-26.
- **Escopo:** workspace pnpm 10.34.9 e Turbo 2.11.13, Automotive movido para `apps/automotive-web`, três fundações executáveis e Compose de desenvolvimento. O painel Automotive permanece nas rotas Astro originais. Legado estático, SQL 001, autenticação e identidade Direção 2 preservados.
- **Ambiente:** Node 26.13.1 Linux via imagem única compartilhada e PostgreSQL 18.7 em volume. Portas de aplicações 4321, 4322, 5173 e 3000 em loopback. PostgreSQL sem porta publicada. O perfil `test` usa outra instância e banco `automotive_test` em memória.
- **Validação:** configuração Compose, instalação congelada, check strict e build nos quatro apps, 6 testes unitários e smoke Automotive aprovados. Health do PostgreSQL e `GET /health` da API, respostas HTTP da homepage, catálogo, login e placeholders, redirect anônimo, recarga de fonte nas quatro aplicações e restart da API verificados. Uma linha de teste persistiu no banco local descartável após `stop` e `up` e após a recriação de todos os contêineres.
- **Integração:** o 403 da baseline foi reproduzido com a mensagem do filtro do Astro. Sem domínios de proxy configurados, o adapter Node standalone constrói a origem com `localhost`, e a suíte enviava `127.0.0.1`. O teste foi alinhado à origem, com validações negativas preservadas. A suíte passou em PostgreSQL isolado, incluindo login, sessão, expiração, logout e rate limiting. A reaplicação do runner também foi verificada após normalizar a versão numérica `001` para a chave `1` do ledger. Nenhuma mudança no SQL, schema ou histórico.
- **Paridade:** os seis arquivos públicos gerados pelo build Automotive, incluindo HTML da homepage e catálogo, CSS e assets, tiveram SHA-256 idêntico à baseline npm do GOAL 00. Chromium verificou homepage, catálogo e login em 375, 768, 1024 e 1440 px, com tipografia esperada, imagens visíveis carregadas, sem overflow ou erros JS. Menu mobile abre, fecha com Escape e devolve o foco.
- **Limitações:** integração React do scaffold Martial Arts emite avisos de APIs Vite depreciadas; check e build concluíram. Produção, proxy, três bancos definitivos e migração de autenticação continuam pendentes, com validações de isolamento e rollback no [plano](architecture/MIGRATION_PLAN.md).
- **Próximo GOAL proposto:** base da API e provisionamento dos três bancos lógicos com papéis e migrations isoladas. Requer autorização própria. [Roadmap](roadmap/ROADMAP.md)

## GOAL 02 do monorepo — Backend e PostgreSQL local

- **Status:** concluído em 2026-11-26.
- **Escopo:** três bancos lógicos no PostgreSQL 18.7, papéis de proprietário, migrator e runtime, Drizzle server-only, migrations versionadas e integração NestJS. Core tem usuários, organizações, vínculos, roles, permissões e sessões. Os outros domínios têm limites de schema e ledgers, sem tabelas de negócio.
- **Compatibilidade:** a migration 001 e o ledger legados permaneceram em `public`. A aplicação Automotive usa um login runtime dedicado às três tabelas legadas, com as mesmas rotas e sessões. O proprietário do banco Automotive foi mantido no ensaio de volume legado. Em volume novo, os três proprietários NOLOGIN foram verificados.
- **Validação:** Compose, instalação congelada, check/build dos quatro apps e do pacote, seis testes unitários, smoke HTTP e integração de autenticação com runtime restrito passaram. Provisionamento e migrations foram repetidos. O teste Drizzle verificou escrita autorizada, erro de unicidade, bloqueio de DDL, bloqueio de acesso aos outros bancos e rede de teste isolada. As rotas públicas e administrativas mantiveram as respostas esperadas e os seis artefatos públicos mantiveram os SHA-256 do GOAL 01.
- **Operação:** `GET /health` e `GET /health/ready` verificados, inclusive 200/503 durante parada do PostgreSQL e recuperação após recriação. Ledgers persistiram. OpenAPI disponível em `/openapi.json`.
- **Backup:** três backups independentes e restores em destinos novos `_restore_test`. Ledgers, UUIDs, dados de teste, timestamps e constraints comparados. Um segundo restore foi recusado no mesmo destino e preservou o conteúdo. O ensaio usa `--no-owner --no-acl`. Papéis e ACL são provisionados separadamente.
- **Pendências:** o ensaio de compatibilidade usou volumes descartáveis com o schema anterior. Dados reais e cutover continuam fora do escopo. Volumes com o legado em outro nome passam por análise antes do provisionamento. Integração React de Martial Arts continua emitindo avisos conhecidos do Vite. Produção e recuperação operacional com papéis/ACL estão adiadas.
- **Próximo GOAL proposto:** ensaiar e reconciliar importação das contas e vínculos do Automotive em `_test`, validar compatibilidade de sessão ou reautenticação e preparar rollback antes de qualquer corte. [Operação](architecture/DATABASE_OPERATIONS.md) · [Roadmap](roadmap/ROADMAP.md)

## GOAL 03 do monorepo — Autenticação e autorização

- **Status:** implementação e ensaio local concluídos. Cutover operacional pendente. O workspace não contém `.env` operacional nem organização Automotive indicada para ativação com contas reais.
- **Implementado:** sessões centralizadas no core via NestJS, cookies host-only, CSRF, rate limit, autorização por vínculo e permissão e seleção explícita de organização. Atribuição de plataforma é explícita. Automotive mantém UI, caminhos SSR e modo legado de rollback.
- **Segurança:** testes isolados passaram para login válido e inválido, conta desativada, expiração, revogação e reinício, rotação, CSRF inválido ou ausente, origem rejeitada, rate limit, manipulação de UUID, falta de permissão, vínculo revogado e projeção sem campos sensíveis. `platform_core_runtime` não altera identidades e vínculos.
- **Migração e rollback:** dry-run sem escrita, conflito abortou a transação, reexecução sem duplicidade. UUID, hash, nome, e-mail, timestamps e estado comparados no ensaio. O teste mudou as rotas SSR do legado ao core e retornou ao legado com rotação de `APP_SECRET`. Os cookies do outro modo foram rejeitados. A CLI interativa registrou organização e papel explícitos sem ecoar a senha.
- **Regressão:** Compose, instalação congelada, checks e builds dos quatro apps, migration e papéis de banco, seis testes unitários Automotive, smoke HTTP e integrações legada e central passaram. Chromium confirmou login/logout, cookies e layouts em 375, 768, 1024 e 1440 px. Os seis artefatos públicos do Automotive mantiveram os hashes do GOAL 02. Health, readiness e OpenAPI verificados.
- **Limites:** o cutover persistente e a importação de contas reais ficaram pendentes de configuração, organização aprovada e reconciliação. Sessões legadas exigem novo login. HTTPS foi verificado na configuração de cookies; TLS real e proxy de produção seguem fora do ambiente local. O aviso Vite do scaffold Martial Arts permanece.
- **Próximo GOAL proposto:** consolidar Automotive público no escopo aprovado, mantendo as URLs, a Direção 2 e a equivalência dos artefatos até introduzir fonte de catálogo autorizada. [Guia de autenticação](architecture/AUTHENTICATION.md) · [Roadmap](roadmap/ROADMAP.md)

## GOAL 04 do monorepo — Fundação pública Automotive

- **Status:** concluído localmente. Homepage e catálogo aprovados preservados, com detalhe de veículo adicionado à Direção 2.
- **Auditoria e estrutura:** o repositório antigo duplicava projeções e rótulos de card e placeholder. `features/catalog` reúne a fonte pública, os formatadores e um contrato com slug, dados opcionais, centavos inteiros, disponibilidade, mídia dimensionada e links sociais opcionais. As 12 fixtures continuam em uma única fonte demonstrativa. Não há busca, filtros, ordenação ou estoque real.
- **Rotas e fronteiras:** `/`, `/veiculos/` e `/veiculos/[slug]/` prerenderizadas em Astro. Slug desconhecido retorna 404. JavaScript público existente atende o menu; o catálogo não hidrata React nem depende do banco. O adaptador futuro consumirá a API pública, com erro explícito quando o estoque operacional estiver indisponível.
- **Design e SEO:** tokens existentes separados em `tokens.css`. Tailwind 4.3.5 compilado somente para os utilitários prefixados do detalhe, sem Preflight. Títulos, descrições e Open Graph por página. Canonical e breadcrumb absoluto foram verificados com origem HTTPS de teste. Demonstrações ficam `noindex, nofollow`; o sitemap permanece sem URLs indexáveis e retorna 404. Não há dados estruturados de oferta fictícia.
- **Validação:** instalação pnpm congelada, Compose, check e build dos quatro apps, seis testes unitários existentes e dois novos, smoke HTTP, integração de banco e autenticação legada e central, health, readiness e `git diff --check` passaram. Chromium verificou 12 URLs, teclado, foco, menu, contraste e o layout em 375, 768, 1024 e 1440 px.
- **Paridade e perf:** quatro pares de homepage e quatro de catálogo coincidiram byte a byte como capturas JPEG. O HTML mudou intencionalmente por links, metadata e dimensões de imagens. Build local mediu 32.293 bytes no CSS público e 750 bytes de JS inline na homepage, antes de compressão. Capturas novas incluem os detalhes. [Capturas GOAL 04](screenshots/goal04/)
- **Pendências:** domínio aprovado, dados operacionais, origem de API, fotografias e contato autorizados. A fonte futura pode exigir SSR do catálogo e dos detalhes. Cutover operacional da autenticação permanece pendente e fora do GOAL 04. Huashu Design indisponível. Não há mudança funcional em Martial Arts.

## GOAL 05 do monorepo — Administração compartilhada

- **Status:** concluído localmente. A SPA React/Vite em `http://admin.localhost:5173` tem login, logout, bootstrap e revalidação da sessão, seletor de organização, navegação por permissão, tema claro e escuro e estados de carregamento, erro, acesso negado e rota desconhecida.
- **Interface:** sidebar recolhível, diálogo móvel, menu de conta, breadcrumb e visão geral com organização, identidade e ações disponíveis. A visão Automotive usa a permissão `automotiveAccess`. A visão Martial Arts exige vínculo ativo na organização do tipo correspondente. O painel administrativo tem tokens próprios e reaproveita a hierarquia editorial da Direção 2. [Design administrativo](ADMIN_DESIGN_SYSTEM.md)
- **Segurança:** proxy Vite de mesma origem, chave própria da ponte, cookies HttpOnly host-only, verificação de origem, CSRF no NestJS e descarte de consultas nas trocas de escopo e no logout. O ensaio verificou credenciais válidas e inválidas, expiração, revogação e retorno ao login com a página aberta, um ou vários vínculos, ausência e revogação de vínculo, ausência de permissão, seleção externa negada, escopo de cookies e campos da resposta. As fixtures ficaram nos bancos `_test`. [Autenticação](architecture/AUTHENTICATION.md) · [Decisão de origem](decisions/goal05-admin-local-origin.md)
- **Validação:** configuração Compose, instalação congelada no Dockerfile, check e build dos quatro apps, oito testes unitários Automotive, dois testes de cache do painel, smoke HTTP, integração Drizzle e autenticação legada e central, health, readiness, OpenAPI e `git diff --check`. O Docker subiu os quatro serviços saudáveis e manteve PostgreSQL sem porta publicada. Uma tentativa inicial de migration legada em um stack novo precedeu a criação do banco e falhou. Provisionar o banco antes da migration resolveu a falha.
- **Visual:** Chromium testou 375, 768, 1024 e 1440 px, contraste de texto, movimento reduzido, teclado e retorno de foco. Foram inspecionadas capturas do painel. As 12 capturas reexecutadas de homepage, catálogo e detalhe Automotive coincidiram byte a byte com o GOAL 04. Huashu Design estava indisponível. [Capturas GOAL 05](screenshots/goal05/)
- **Pendências:** corte operacional Automotive depende da autorização e reconciliação da origem real. A identidade pública de Martial Arts e as regras de gestão de veículos e alunos dependem das aprovações das etapas correspondentes.

## GOAL 06A do monorepo — Estoque Automotive

- **Status:** concluído localmente. O NestJS tem estoque relacional para carros, motos e outros veículos, além de catálogos de marcas, modelos e equipamentos por organização. O catálogo inicial opcional tem apenas nomes factuais e categorias.
- **Regras:** rascunhos aceitam campos incompletos. Publicação exige preço positivo em centavos, atributos obrigatórios e capa verificada. Reservados e vendidos continuam públicos enquanto publicados. Arquivamento oculta o veículo. Revisão, lock de linha e eventos na mesma transação protegem alterações concorrentes.
- **Autorização:** sessão central e vínculo Automotive ativo, organização selecionada, permissão específica, origem e CSRF. O cadastro de permissões não atribui novos privilégios. O teste confirmou isolamento por organização e rejeição de administrador de plataforma sem vínculo. [Requisitos e contratos](requirements/AUTOMOTIVE_INVENTORY.md)
- **Dados:** `003_automotive_inventory_permissions.sql` e `002_inventory.sql` passaram em bancos isolados e em rerun antes da aplicação aditiva ao volume local de desenvolvimento. PostgreSQL continua sem porta publicada. [Decisão](decisions/goal06a-inventory-publication.md)
- **Validação:** Compose, instalação congelada, TypeScript, builds dos quatro apps, oito testes unitários Automotive, dois testes de cache do painel, smoke HTTP, integrações de banco, autenticação e estoque, health, readiness, OpenAPI e `git diff --check`. O teste de isolamento tinha uma contagem fixa de migrations e passou após validar os nomes completos dos ledgers. A primeira captura de catálogo em 1440 px divergiu. Na repetição Chromium, as 12 capturas coincidiram byte a byte com o GOAL 04.
- **Pendências:** publicação operacional depende da mídia em 07A. As integrações do painel, Astro, contato e Instagram seguem etapas próprias. O corte operacional da autenticação Automotive permanece pendente.

## GOAL 06B do monorepo — Gestão de estoque no painel

- **Status:** concluído localmente.
- **Escopo:** estoque integrado ao painel compartilhado em `admin.localhost`. Inclui listagem paginada, filtros na URL, formulário de rascunho e edição, catálogos, ações de situação, prontidão de publicação e histórico. [Fluxos e permissões](requirements/AUTOMOTIVE_INVENTORY.md#painel-compartilhado)
- **Integração:** o Vite encaminha rotas administrativas de estoque pela mesma origem. A API passou a retornar permissões granulares, nomes dos equipamentos vinculados, filtro de modelos por marca e histórico paginado. O servidor continua verificando o escopo. A atribuição de papel depende de comando explícito e provisionamento autorizado.
- **Concorrência e sessões:** revisões vencidas preservam os dados digitados e exigem conferência e novo envio. A primeira passagem no Chromium identificou a invalidação de consultas do novo contexto após troca de organização. A limpeza foi ajustada para preservar o escopo atual e ganhou teste unitário.
- **Validação:** Compose, instalação congelada, TypeScript, builds dos quatro apps, testes unitários e smoke, PostgreSQL, autenticação e estoque passaram. Chromium com duas sessões validou revisão vencida, cadastro e edição, catálogo, histórico, revogação, expiração, CSRF e troca de organização. As 12 capturas públicas coincidiram byte a byte com o GOAL 04. [Capturas do painel](screenshots/goal06b/)
- **Pendências:** publicação real depende do GOAL 07A e de capa verificada. O catálogo público Astro segue com sua fonte demonstrativa. O corte operacional do login Automotive continua em etapa própria.

## GOAL 07A — mídia Automotive concluída localmente

Upload multipart, três variantes WebP, galeria administrativa por organização, capa verificada, publicação e entrega HTTP implementados. O relatório de reconciliação é somente leitura. [Guia de operação](architecture/MEDIA_STORAGE.md)

Passaram no Docker as migrations e a integração PostgreSQL, o roteiro HTTP do estoque com fotos sintéticas, a regressão do workspace com `pnpm check`, `pnpm build` e `pnpm test`, e o roteiro Chromium com quatro larguras e dois temas. A repetição após ajustar o seletor e o campo de texto alternativo também passou. A leitura de um WebP em um segundo contêiner sem root confirmou a persistência em volume nomeado de teste. [Capturas da galeria](screenshots/goal07a/)

O ensaio coordenado validou 69 variantes restauradas com chaves, tamanhos e hashes preservados. Em um projeto Compose isolado, a API também serviu uma capa WebP restaurada por HTTP, com bytes idênticos ao arquivo. Os testes HTTP cobrem disco sem escrita, publicação com variante ausente, reconciliação e concorrência no limite de 20 fotos.

A execução combinada final do Chromium e da integração HTTP passou com ordenação por arraste e por botões. Os dez testes unitários de mídia passaram. As 12 capturas de homepage, catálogo e detalhe do site público coincidiram byte a byte com o GOAL 04. A instalação congelada e os builds passaram. O aviso do Vite para o pacote inicial de 503,50 kB permanece.

## GOAL 06C — Catálogo público com estoque ao vivo

- **Status:** implementação local concluída; bootstrap repetível e fluxo Automotive → API → Astro validados em contêineres isolados. Nenhum corte de autenticação, dado real ou ambiente de produção foi usado.
- **Renderização:** Astro Node SSR sob demanda para `/`, `/veiculos/` e `/veiculos/[slug]/`; as páginas institucionais seguem pré-renderizadas. Respostas do estoque e da mídia usam `no-store`. Sem hidratação React; filtros usam GET e URL, e a galeria usa um script pequeno para teclado, miniaturas e diálogo.
- **Fonte e isolamento:** API pública validada em runtime; `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` UUID é independente da configuração legada de autenticação. UUID ausente/inválido resulta em estado controlado. A seleção vem somente do ambiente e é aplicada à API de veículos e de mídia. Fixtures antigas não são importadas nem usadas pelas rotas normais.
- **Apresentação:** homepage consome destaques publicados disponíveis/reservados e omite vendidos; catálogo com busca, categoria, marca, modelo, preço, situação, ordenação e paginação URL, 12 itens; detalhe cobre carros, motos e outros veículos, fotos ordenadas e especificações aplicáveis. Disponível, reservado e vendido têm texto explícito; veículos privados retornam 404. Erros upstream retornam 503.
- **Fotos e segurança:** capa somente na listagem; galeria ordenada só no detalhe. A rota same-origin admite UUID e variantes fixas, consulta apenas a API interna e não aceita destinos do cliente. A API reaplica organização e visibilidade em cada leitura de foto. Arquivos servidos com MIME WebP, `no-store` e `nosniff`.
- **SEO:** local permanece `noindex,nofollow`; canonical, Open Graph e sitemap exigem configuração explícita de origem/habilitação. Detalhe publicado tem metadados dinâmicos e breadcrumbs estruturados; erro e 404 não recebem metadados de veículo.
- **Bootstrap:** o link Compose de override torna `docker compose up -d` equivalente à stack de desenvolvimento; portas 4321, 4322, 5173 e 3000 ficam no loopback, PostgreSQL não é publicado. `bash infra/scripts/bootstrap-local.sh` passou duas vezes em projeto de teste isolado e uma vez no projeto local `meuprojeto`. No projeto existente, aplicou a migration legada `001_admin_auth.sql` que faltava, preservou o proprietário legado e verificou as migrations gerenciadas; não houve rotação de credenciais, criação de usuário ou remoção de volume. Os quatro serviços e PostgreSQL ficaram saudáveis. Home, catálogo, Martial Arts e readiness da API responderam 200; o admin respondeu 200 no host `admin.localhost`. O estoque público local permaneceu no estado controlado sem organização configurada; detalhe não configurado respondeu 503 sem revelar erro interno.
- **Validação:** `pnpm check`, `pnpm build` e `pnpm test`; instalação/build congelados na imagem; Compose config; PostgreSQL de teste para auth, inventário, organizações e mídias; smoke HTTP; Chromium administrativo e público; OpenAPI, health/readiness e `git diff --check` passaram. Sitemap explicitamente habilitado no servidor isolado de teste incluiu veículo publicado e omitiu slugs ocultos/arquivados. O navegador executou carro draft→upload→capa/ordem→publicação→catálogo/detalhe→preço/destaque→reservado→vendido→ocultar; conferiu 404 de detalhe, lista e mídia após ocultar. Motos e outros foram publicados, fotografados e exibidos como vendidos; especificações incompatíveis foram omitidas. Sem rebuild durante as mutações.
- **Performance observada:** assets do build público: JS inline 998 B na homepage/listagem, 2.283 B no detalhe; CSS inline 151 B, 921 B e 3.949 B. Na execução Chromium final após a verificação do reordenamento publicado: 7 respostas sequenciais em Node local no contêiner, mediana 5,1 ms catálogo e 4,6 ms detalhe (faixas 4,4–5,9 ms e 4,3–5,8 ms). São medições de loopback com fixtures, sem representar latência de produção. Galeria solicita média e thumbs inicialmente; variante grande só ao abrir ampliação. Fotos sintéticas não são imagens comerciais.
- **Visual:** screenshots Chromium em 375, 768, 1024 e 1440 px em `screenshots/goal06c/`, mais moto e outros em 375 px. As telas foram inspecionadas; tipografia, navegação, cores, hierarquia e superfícies seguem a Direção 2. Áreas coloridas nos cards/detalhe são fotografia sintética de teste. A homepage mantém seções institucionais existentes; conteúdo comercial ainda identificado como provisório.
- **Limitações:** não há organização, administrador ou veículo comercial real criado. A configuração pública local existente continua sem presumir organização. Requisições já concluídas pelo navegador não podem ser revogadas, embora novas leituras sejam revogadas com `no-store`. Falhas temporárias das imagens exibem aviso. O aviso preexistente do bundle inicial Vite administrativo permanece fora deste GOAL.
- **Próximo GOAL proposto:** GOAL 07B; formulário de interesse segue fora desta entrega.

## GOAL 07B — Links sociais por veículo

- **Status:** implementação local concluída em 2026-11-26; validações automatizadas executadas.
- **Escopo executado:** contrato Automotive compartilhado de normalização/validação de links Instagram; migration 005 com tabela por veículo, limite de ordem e concessões restritas ao runtime; API administrativa autenticada por organização, CSRF e revisão de veículo; projeção pública somente no detalhe do veículo visível; painel para adicionar, editar, remover e reordenar; apresentação no detalhe público com abertura segura em nova aba.
- **Permissões:** reutiliza `automotive.vehicles.read` e `automotive.vehicles.update`; não concede papéis nem cria novas permissões. Cada alteração incrementa a revisão do veículo e registra evento `social_links_changed`.
- **Limites:** HTTPS, host `instagram.com`/`www.instagram.com`, caminhos `/p/` ou `/reel/`, no máximo 20 por veículo, URL até 2048 caracteres e título até 120. Consulta/fragmento são removidos antes de persistir; duplicate normalizada rejeitada.
- **Validação:** instalação congelada e `pnpm check`, `pnpm build` e `pnpm test` do workspace passaram no container Node. Compose foi validado. A migration 005 foi aplicada no PostgreSQL `automotive_test`; a integração autenticada verificou escopo de organização, permissões, CSRF, CRUD, normalização, duplicatas, ordenação persistida, eventos de auditoria e projeção pública. Chromium completou o fluxo de criar dois links, reordenar, editar título, conferir ordem no SSR, remover, validar layout em quatro larguras e confirmar ausência de chamadas ao Instagram. O runner público também passou catálogo/detalhe, falha upstream, geração controlada de sitemap e medições de loopback. `git diff --check` passou. O primeiro ensaio Chromium expôs uma espera não determinística do próprio teste; o seletor foi corrigido para aguardar a primeira linha e a execução completa seguinte passou.
- **Capturas:** detalhe com links em `docs/screenshots/goal07b/detalhe-instagram-{375,768,1024,1440}.png`; arquivos 375 e 1440 px foram inspecionados. A Direção 2, o espaçamento e a apresentação tipográfica permanecem consistentes; o detalhe mostra os títulos na ordem persistida.
- **Pendências/limites:** sem bloqueios conhecidos no escopo local. OpenAPI foi exercitado pela integração contra a API iniciada pelo runner. O teste não confirma existência, autoria ou conteúdo das publicações, conforme o limite funcional definido. O ambiente Windows/WSL não tem Node local; comandos reproduzíveis usam Docker. A tentativa `.goal07b-deps` foi mantida, ignorada pelo Git, sem tocar no `node_modules` existente.
## GOAL 07C — Contatos comerciais e conclusão Automotive

- **Status:** concluído localmente em 2026-11-27; GOAL 08 não iniciado.
- **Implementação:** migrations core 004 e Automotive 006, permissões sem atribuição automática, configuração comercial com revisão, WhatsApp contextual, envio same-origin de interesse, proteção honeypot/idempotência/limite, snapshot de veículo, eventos de auditoria e gestão paginada de leads no admin.
- **Privacidade e operação:** dados ficam no banco Automotive. Arquivar lead não apaga dados; retenção por prazo definido pelo negócio está pendente. O guia descreve acesso, minimização, exclusão autorizada por operador e necessidade de revisão do aviso antes do lançamento. O README registra as migrations e a concessão explícita de permissões por papel.
- **Validação:** instalação congelada passou no Docker; `pnpm check`, `pnpm build`, `pnpm test`, `auth:test`, `test:integration`, `inventory:test` com Chromium e `automotive-web test:integration` passaram. Compose config, OpenAPI, readiness, ledgers e permissões entre organizações passaram. As migrations core 004 e Automotive 006 foram primeiro validadas nos bancos `_test` e então verificadas aplicadas no banco local. `bootstrap-local.sh` iniciou stack existente sem remover volumes nem rotacionar credenciais. Admin, API, Automotive, Martial Arts, `/contato/` e `/privacidade/` responderam 200 nos endereços locais. O E2E autenticou admin, salvou configurações, confirmou WhatsApp no SSR, publicou/submeteu consulta por veículo, atualizou status e observação do lead; em paralelo validou veículos, fotos, categorias, status, ocultação, organização, sessão e ausência de requisições externas ao WhatsApp/Instagram.
- **Desempenho observado no container local:** build SSR mediu homepage JS/CSS inline 2.339/151 B, catálogo 2.339/921 B e detalhe 3.624/5.436 B. Sete respostas sequenciais no runner local tiveram mediana 6,3 ms em catálogo e 6,4 ms em detalhe; esses tempos não representam internet, carga concorrente ou navegador de produção.
- **Capturas inspecionadas:** homepage, catálogo e detalhe públicos em 375/768/1024/1440 px; formulário, comercial, lead, estoque e galeria em `screenshots/goal07c/`. Imagens com conteúdo de teste sintético. A Direção 2 e a identidade do admin foram preservadas.
- **Limites:** nenhuma organização, conta ou informação comercial real foi criada. Retenção e exclusão automáticas não estão implementadas; o status arquivado não apaga dados. O responsável do negócio precisa definir prazo de retenção, canal de privacidade e revisar o aviso antes de habilitar o formulário publicamente. A atribuição das quatro novas permissões é explicitamente manual e deve considerar todas as memberships que usem o papel.
- **Revalidação desta continuação:** `pnpm check`, `pnpm test`, Compose, readiness, health e OpenAPI passaram no estado atual após o início do GOAL 10. Foi acrescentada a integração PostgreSQL isolada `apps/api/scripts/integration-automotive-contacts.mjs`; ela verificou configuração ausente/desabilitada/habilitada, DTO público sem metadados internos, honeypot, privacidade, slug não publicado, submissão duplicada concorrente (uma gravação), rate limit, filtros, isolamento, auditoria e edição concorrente. A gravação agora usa `ON CONFLICT ... DO NOTHING` para responder conflito de forma previsível quando a mesma chave chega simultaneamente. A validação autenticada em Chromium do fluxo completo permanece coberta pelo registro E2E original acima, não repetida nesta revalidação.
- **Referências:** [requisitos Automotive](requirements/AUTOMOTIVE_INVENTORY.md), [arquitetura de contatos](architecture/AUTOMOTIVE_CONTACTS.md), [capturas locais](screenshots/goal07c/).

## GOAL 08 — Descoberta visual Martial Arts

- **Status:** concluído; Direção 3 — Contemporary Tradition aprovada pela proprietária para Martial Arts.
- **Escopo:** seletor e três estudos locais preservados como histórico da decisão; conteúdo e figuras dos estudos eram provisórios e não foram convertidos em dados institucionais reais. As prévias são removidas da saída do build.
- **Validação:** Chromium em 375, 768 e 1440 px verificou âncoras, foco visível em todos os links, `noindex` e ausência de overflow; capturas inspecionadas e disponíveis em `screenshots/goal08/`. A barra do Astro nas imagens pertence ao ambiente de desenvolvimento. Check e build específicos passaram; seis pares principais de cores mediram contraste entre 5,59:1 e 16,19:1.
- **Decisão:** Direção 3 foi escolhida e aplicada na fundação pública do GOAL 09. Conteúdo institucional real, modalidades e fotografias continuam sujeitos a fornecimento/autorização da escola. [Comparativo e referências](design/MARTIAL_ARTS_DIRECTIONS.md).

## GOAL 09 — Site público Martial Arts e Adminer

- **Status:** concluído localmente; fundação pública e Adminer implementados sob a Direção 3 aprovada.
- **Site:** rotas institucionais, modalidades por slug, professores, horários, galeria e contato em Astro estático. Contrato tipado preparado para futura API; aula experimental sem envio ou persistência. Sem nome oficial, modalidades, horários, credenciais de professor, contato ou imagens reais inventados. `noindex` permanece ativo; origem canônica HTTPS opcional e lista de rotas para futuro sitemap.
- **Adminer:** imagem oficial `adminer:4.8.1` no Compose de desenvolvimento, loopback 8080 e servidor padrão `postgres`. Sem credenciais no serviço. PostgreSQL continua sem porta publicada; regras SCRAM inalteradas. As credenciais runtime autenticaram nos três bancos a partir da rede do Adminer.
- **Validação:** check e build Astro passaram; Chromium percorreu páginas nas quatro larguras, checou foco em todos os links, ausência de overflow, `noindex` e 404 para slug inexistente. Capturas em `screenshots/goal09/`; homepage e estados vazios inspecionados. Adminer respondeu HTTP 200. A barra de desenvolvimento foi ocultada nas capturas. Comparação com a Direção 3: navegação ampliada e estados vazios substituem conteúdo demonstrativo; hero, cores, tipografia e composição foram preservados. A legenda da arte provisória recebeu fundo escuro para legibilidade.
- **Pendente de negócio:** identidade oficial, textos, modalidades, professores, horários, fotografias autorizadas, contato e disponibilidade de aula experimental. Sem gestão escolar ou persistência de consultas.

## GOAL 10 — Sistema de gestão Martial Arts

- **Status:** implementação concluída e validada localmente; a auditoria GOAL 11 registrou descontos familiares como requisito ainda ausente.
- **Implementado nesta continuação:** migrations aditivas 012–013 conectam exames aprovados a promoções e dão suporte a exceções de horário vinculadas ao horário semanal; edição da turma preserva identidade recorrente. API e painel criam cancelamento, remarcação ou substituição; a página pública Horários mostra exceções autorizadas. Histórico de presença por turma já mostra sumário e sessões filtradas por intervalo. Os formulários escolares receberam controles/labels responsivos coerentes com os tokens do painel. O alvo unitário da API foi separado das integrações PostgreSQL escolares, que exigem cluster `_test`.
- **Validação executada nesta continuação:** E2E `auth:test` completo passou em Chromium e PostgreSQL `_test`; além de autenticação, sessão, tema e isolamento, percorreu a UI autenticada configurando e publicando a escola, modalidade e turma, e confirmou sem rebuild o SSR atualizado em homepage, catálogo/detalhe de modalidade e horários. Enviou solicitação experimental pelo site público, administrou a solicitação e converteu-a em aluno/matrícula. Criou prova, aprovou participante, registrou graduação inicial e promoção associada à prova. Criou plano, atribuição e cobrança mensal; registrou pagamentos parciais, estornou pagamento e conferiu relatório. Enviou e publicou foto sintética na galeria administrativa e verificou a variante WebP same-origin na galeria pública. O fluxo de sessão encontrou e corrigiu a rota GET de sessões ausente no proxy Vite. O painel agora edita exceções versionadas, mantendo os dados do horário semanal; o E2E converteu a sessão descartável em cancelamento e confirmou a publicação SSR. A tela oculta o formulário de criação enquanto a sessão está selecionada. Outras correções desta passagem: `GET instructor-users`, ID vazio de sessão semanal, remontagem do formulário de cobrança, serialização da ordem de mídia e sincronização do tipo de progressão após graduação inicial. `docker compose --profile test --profile browser run --build --rm auth-browser sh -ec 'pnpm check && pnpm test'` passou para os sete workspaces, incluindo Astro checks, unit tests e smoke HTTP antes do último ajuste; a compilação de todos os sete pacotes e o `auth:test` Chromium/PostgreSQL passaram novamente após ele. As capturas `goal10-turmas-1440.png`, `goal10-financeiro-{375,1440}.png` e `goal10-galeria-{admin,publica}-375.png` foram inspecionadas. Os dez testes PostgreSQL `test-school-*.mjs`, executados antes desta continuação, passaram sequencialmente em `_test`. Migrations 012–013 foram validadas em `_test` e verificadas no banco local, sem reset de volume/dados. Health, readiness, OpenAPI, 28 combinações de rotas públicas em quatro larguras, 12 capturas e `git diff --check` passaram anteriormente nesta execução do GOAL.
- **Tentativas inválidas e resolução:** `pnpm` não está instalado no host; comandos devem rodar em Docker. Uma primeira chamada `docker compose exec admin` usou imagem antiga: `astro check` reportou o problema de narrowing corrigido nesta continuação, enquanto o pacote API executado nessa imagem tentava globs antigos de integrações como testes unitários. A validação seguinte reconstruiu `auth-browser` a partir da árvore atual e os checks/tests passaram. Não se considera o resultado da imagem antiga como aprovação.
- **Revalidação de autorização:** `auth:test` em Chromium criou um usuário com apenas `attendance.assigned.read/manage`, verificou listagem restrita às sessões da turma atribuída, registrou presença permitida e exercitou a matriz de leituras e mutações dos demais módulos, todas negadas com 403. Também verificou controles de gestão ocultos. A página de presença foi capturada e inspecionada em 375 e 1440 px.
- **Limitações conhecidas:** conteúdo público da escola permanece deliberadamente não configurado até autorização e fornecimento de informações reais. Política de retenção/exclusão e avisos de privacidade ainda dependem de decisão da escola. Relatórios financeiros mostram posição corrente, sem snapshot histórico; geração recorrente é idempotente sob ação administrativa, sem job. Papéis são templates explícitos, sem atribuição automática.
- **Documentação:** [requisitos e estado Martial Arts](requirements/MARTIAL_ARTS_MANAGEMENT.md); setup local na seção Martial Arts do README. Nenhuma conta, organização ou informação operacional real foi criada.

## GOAL 11 — Auditoria final, segurança, performance e QA

- **Status:** auditoria e regressão local executadas em 2026-11-28; aceite funcional **NÃO APTO** pela ausência de descontos familiares. GOAL 12 segue adiado.
- **Escopo preservado:** nenhuma organização, conta, veículo, aluno ou dado comercial real foi criado. O PostgreSQL e o volume operacionais não foram apagados, reinicializados, restaurados ou submetidos a migrations nesta auditoria.
- **Correções:** atualização de `tsx` 4.21.0 para 4.23.15 após alerta baixo transitivo do `esbuild`; expectations do teste de ledgers alinhadas às migrations atuais; README agora monta scripts/source da API somente para leitura durante integrações; teste PostgreSQL de corrida financeira acrescentado.
- **Validação atual:** Dockerfile completou `pnpm install --frozen-lockfile`; a repetição manual no container falhou ao acessar o registry (`EAI_AGAIN`). `pnpm check`, builds dos sete workspaces, `pnpm test`, `auth:test` Chromium, `test:integration`, `inventory:test`, 12 integrações `test-school-*.mjs`, contatos Automotive, `pnpm audit --prod`, Compose, health/readiness, OpenAPI e `git diff --check` passaram. A primeira instalação isolada sem `CI=true` foi recusada pelo pnpm por ausência de TTY; os checks seguintes usaram dependências da imagem Docker congelada. Autenticação foi repetida após aplicar migrations e provisionamento no cluster `_test`.
- **Segurança e dados:** nenhum achado crítico/alto confirmado; alerta baixo resolvido. Integrações exercitaram sessão, isolamento, instrutor, financeiro, dados privados, deduplicação e limites. Não equivale a pentest ou aprovação legal.
- **Restauração:** evidência anterior de três bancos em `_restore_test` e 69 variantes Automotive é mantida; GOAL 11 restaurou `martial_arts_test` e comparou variantes sintéticas por referência, tamanho, MIME e SHA-256. Nada foi restaurado sobre bancos operacionais.
- **Performance:** painel 505,38 kB inicial JS/160,02 kB gzip (aviso >500 kB continua); Automotive CSS 32.293 B/6.996 gzip sem JS externo; Martial Arts JS 184.362 B/57.630 gzip e CSS 5.980 B/1.851 gzip. Medianas do catálogo local: 4,896–5,382 ms em duas séries de sete GETs; não é benchmark de produção.
- **Pendências:** desconto familiar; decisões comerciais de privacidade, retenção/exclusão e autorização de fotografias; origem pública aprovada e infraestrutura de produção. A matriz, comandos e limites estão em [aceite final](qa/FINAL_ACCEPTANCE.md). Capturas sintéticas em `screenshots/goal11/` foram inspecionadas.
- **Histórico:** validações de Automotive e Martial Arts que não foram repetidas nesta auditoria estão identificadas como históricas em `docs/qa/FINAL_ACCEPTANCE.md`.

## GOAL 11.1 — Descontos familiares e aceite funcional

- **Status:** concluído localmente. A lacuna de desconto familiar apontada pela auditoria foi implementada; o aceite funcional local passa a **APTO**. Produção permanece **NÃO APTO** por decisões de negócio, privacidade e infraestrutura ainda pendentes.
- **Implementação:** migrations aditivas Martial Arts 014/015; grupos e membros escopados por organização e sem vínculo de guarda legal; desconto percentual configurável e desativado por padrão; elegibilidade por aluno ativo/plano recorrente elegível no mês; modos todos/adicionais com aluno principal; preview administrativo e snapshots das regras em novas cobranças.
- **Regra financeira:** centavos inteiros e arredondamento half-up; desconto individual manual justificado tem precedência sobre familiar, sem composição. Apenas cobranças recorrentes futuras são afetadas; cobranças existentes permanecem inalteradas. Auditoria reutiliza `finance_events`; concorrência usa lock/revisão existente e grupo bloqueado durante a emissão.
- **Autorização:** leitura exige `martial_arts.charges.read` e `martial_arts.students.read`; escrita exige `martial_arts.charges.manage` e `martial_arts.students.manage`. Não foram criadas concessões automáticas de permissões.
- **Validação:** migrations aplicadas a `martial_arts_test` e depois ao banco local existente. `test-school-finance.mjs`, `test-school-finance-concurrency.mjs` e `test-school-family-discounts.mjs` passaram. `auth:test` Chromium confirmou criação/prévia do grupo, negação ao instrutor, finanças e telas. Typechecks/builds de API/Admin e `git diff --check` passaram; detalhes em `docs/qa/FINAL_ACCEPTANCE.md`.
- **Capturas:** `docs/screenshots/goal11_1/family-validated/`, viewport real 375 e 1440 px, inspecionadas.
- **Bundle Admin:** builds concluíram; imagem browser-test mediu 509,98 kB bruto/161,19 kB gzip e container dev mediu 701,05 kB/214,68 kB. A diferença entre ambientes não foi explicada; o aviso Vite >500 kB continua registrado.
- **Pendências:** política de retenção/exclusão e demais decisões indicadas no relatório final continuam obrigatórias antes do uso real/produção. GOAL 12 não iniciado.

## Situação atual do GOAL

GOAL 07C, GOAL 08–10 e GOAL 11.1 mantêm implementação local validada. A aceitação funcional local está **APTO** após a validação do desconto familiar em GOAL 11.1. Produção está **NÃO APTO** por decisões comerciais, privacidade e infraestrutura não aprovadas. GOAL 12 não foi iniciado.

## GOAL 13A — Usabilidade escolar e gestão de alunos por turma

- **Status:** concluído e validado localmente em 2026-11-28. Nenhum dado real ou migration foi criado/aplicado neste GOAL.
- **Causa da turma indisponível:** a API devolvia o detalhe HTTP 200 sem o nome da modalidade, obrigatório no contrato Zod do painel; a resposta era rejeitada e aparecia como turma indisponível. O endpoint agora inclui modalidade, professores, horários, ocupação e vagas. A tela separa 404, 403/401 e falha temporária com tentativa de recarga; turma inativa continua acessível em modo de consulta.
- **Busca e navegação:** busca escolar recebeu ícone, contraste, borda, foco visível e área de interação confortável nos temas claro/escuro; campos equivalentes em modalidades e turmas usam o mesmo componente. Voltar nas fichas de aluno e turma usa links explícitos que funcionam em acesso direto e por teclado, com seta e estados visuais consistentes; controles Martial Arts existentes também foram uniformizados.
- **Vínculos de turma:** detalhe mostra modalidade, professores, horários, local, status, capacidade, ocupação e vagas. Busca, inclusão e remoção reutilizam `enrollment_classes` e o serviço de matrículas. A inclusão exige aluno/matrícula ativos na modalidade, evita duplicatas e respeita capacidade sob lock transacional; matrícula ausente oferece rota explícita para matrículas. Remoção pede confirmação, encerra o vínculo histórico, atualiza revisão/auditoria e preserva aluno, matrícula, presença, graduação e financeiro. RBAC existente e escopo organizacional foram mantidos.
- **Validação:** os checks e builds focados de Admin e API passaram no Docker; aviso preexistente do Vite sobre chunk acima de 500 kB permanece. Integrações PostgreSQL escolares de turma/matrícula passaram em `_test`, incluindo concorrência na última vaga, duplicidade, autorização, vínculo encerrado e históricos preservados. O Chromium autenticado passou busca, contraste nos dois temas, ficha de aluno por rota direta, Voltar por teclado, detalhe de turma, status inativo, link para matrícula ausente, inclusão/remoção, limite de capacidade, duplicidade, 403 e conferência dos registros históricos. `git diff --check` passou. Capturas desktop clara/escura e mobile estão em [screenshots GOAL 13A](screenshots/goal13a/); foram inspecionadas.
- **Limites:** o ensaio foi local e usou exclusivamente dados sintéticos em banco `_test`; nenhuma migration era necessária. Huashu Design não estava disponível nesta sessão; foram preservados os tokens e padrões existentes. GOAL 12 permanece fora deste escopo.
