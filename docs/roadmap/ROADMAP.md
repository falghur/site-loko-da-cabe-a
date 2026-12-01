# Roadmap

Cada GOAL tem escopo próprio. Requisitos, dados e critérios de aceite de etapas futuras devem ser definidos antes de sua implementação.

## GOAL 00 — Fundação do projeto

- [x] Registrar regras permanentes e documentação inicial.
- [x] Preparar a estrutura inicial sem recursos comerciais.

## GOAL 01 — Homepage demonstrativa

- [x] Criar a homepage original com navegação, veículos demonstrativos, diferenciais, apresentação institucional e rodapé.
- [x] Preservar o conteúdo original durante a migração.

## GOAL 01.1 — Migração Astro e identidade visual

- [x] Migrar a homepage para Astro com TypeScript strict e saída estática.
- [x] Extrair layout, componentes, tipos, conteúdo e comportamento para `src/`.
- [x] Passar `npm run check` e `npm run build`.
- [x] Preparar e revisar três propostas visuais completas, com capturas desktop e mobile.
- [x] Aguardar e registrar a aprovação da Direção 2.
- [x] Aplicar a direção escolhida ao site Astro, finalizar os tokens de `docs/DESIGN_SYSTEM.md` e validar novamente.

## GOAL 02 — Catálogo público de veículos

- [x] Modelar `Vehicle` com TypeScript strict e valores monetários em centavos.
- [x] Criar 12 veículos fictícios autorizados para demonstração, identificados como conteúdo não comercial.
- [x] Separar fixtures, contrato de repositório e apresentação para permitir futura substituição por API.
- [x] Criar `/veiculos` com cabeçalho, apresentação, contador, cards responsivos, rodapé e estado vazio.
- [x] Integrar destaques da homepage pelo repositório e apontar a chamada para o catálogo.
- [x] Preservar a Direção 2, usar placeholders SVG locais e documentar fontes de imagens.
- [x] Passar `npm run check`, `npm run build` e revisar rotas, responsividade, menu, âncoras, estados, preços e console.
- [x] Salvar screenshots desktop e mobile e atualizar a documentação do projeto.

## GOAL 02.1 — Consolidação da identidade visual

- [x] Registrar a Direção 2 como identidade definitiva e regra permanente do projeto.
- [x] Remover propostas descartadas, páginas demonstrativas, CSS, capturas e assets exclusivos sem uso ativo.
- [x] Preservar os arquivos legados do site, os assets ativos e as capturas de produção.
- [x] Manter fontes e licenças dos assets ativos documentadas em `docs/ASSET_SOURCES.md`.
- [x] Centralizar tokens e padronizar componentes visuais sem redesenhar homepage ou catálogo.
- [x] Documentar padrões futuros de catálogo, detalhe, administração, formulários, mídia, tabelas, modais e estados, sem implementá-los.
- [x] Passar `npm run check` e `npm run build`; verificar referências, rotas e aparência da homepage e do catálogo.

## GOAL 03 — Backend PostgreSQL e autenticação administrativa

- [x] Configurar adapter Node standalone e manter homepage/catálogo pré-gerados.
- [x] Criar conexão PostgreSQL centralizada com pool e parâmetros de segurança.
- [x] Criar migrations versionadas para usuários, sessões e rate limiting persistente.
- [x] Preparar CLI sem eco de senha para provisionar o primeiro administrador; sem cadastro público ou credenciais padrão.
- [x] Implementar login/logout, sessões server-side, expiração, revogação, CSRF, validação e proteção central de rotas.
- [x] Criar `/admin/login` e dashboard inicial na Direção 2, sem ferramentas de estoque ou estatísticas fictícias.
- [x] Documentar arquitetura, segurança, ambiente, dependências e operação local.
- [x] Passar `npm run check`, `npm run build`, testes unitários e smoke HTTP sem banco.
- [ ] Aplicar migrations e executar cenários de autenticação em PostgreSQL de teste isolado.
- [ ] Verificar login/dashboard em navegador, responsividade nas larguras definidas e console; captura headless do Edge foi bloqueada no ambiente.

**Estado:** implementação local feita; validação completa depende de PostgreSQL, indisponível no ambiente desta execução. Docker também indisponível; nenhum Compose foi criado. Não considerar integração aprovada até executar os testes pendentes descritos em `docs/PROJECT_STATUS.md` e `docs/ARCHITECTURE.md`.

## Escopos futuros sem numeração

Filtros avançados, páginas individuais de veículos, catálogo abastecido por backend, gestão de estoque, negociação, upload de mídia, recuperação de senha, perfis adicionais e publicação precisam de requisitos e Goals explicitamente aprovados. Não foram iniciados pelo GOAL 03.

## Série do monorepo

A numeração abaixo pertence à migração. Os GOALs acima são históricos. A implementação atual é local com Docker Compose. VPS, Caddy, R2, GHCR e deploy continuam adiados até autorização do GOAL de produção. [Auditoria](../architecture/CURRENT_STATE.md) · [Arquitetura-alvo](../architecture/TARGET_ARCHITECTURE.md) · [Plano](../architecture/MIGRATION_PLAN.md)

| GOAL e objetivo | Escopo, dependências e arquivos | Aceite e validações obrigatórias | Risco e preservação |
| --- | --- | --- | --- |
| 00 — Auditar e planejar | Worktree atual, evidência de ambiente, baseline, arquitetura e roadmap em `docs/`. | Inventário, testes disponíveis executados e limitações registradas, diff restrito à documentação. | Evitar confundir histórico com validação atual. Nenhum corte. |
| 01 — Fundação e Docker (concluído) | Build existente migrado para o workspace. `apps/automotive-web`, manifests, pnpm/Turbo, configs comuns, Compose de dev, Dockerfile e README. | Bootstrap limpo com Docker/Compose/Git no WSL, hot reload e build estático/SSR. `docker compose config`, build, health, check, unit e smoke; preservar URL, visual e Argon2 em Linux. Integração aprovada em PostgreSQL de teste após alinhar origem de teste ao Astro. | Cache e módulos nativos. Preservar legado e npm como ponto de retorno no histórico, com um lockfile ativo na nova versão. |
| 02 — Base de API e PostgreSQL (concluído localmente) | Depende de 01. `apps/api`, `packages/database`, `infra/postgres`, contratos iniciais e health. Provisionar três bancos e papéis. | Nest/Fastify responde, OpenAPI e health corretos, migrations repetíveis em `_test`, credenciais incapazes de acessar outro banco ou executar DDL em runtime. | Privilégios e divergência de migrations. Isolar os bancos novos, manter conexão e schema legados. |
| 03 — Autenticação central local (ensaiada em `_test`) | Depende de 02 e da paridade da autenticação em banco isolado. Core auth, organizações, permissões, CLI e ponte SSR. | Import e rollback ensaiados, UUIDs e PHC preservados, sessão, CSRF, revogação, rate limit, login/logout e negação por org/IDOR verificados em banco real e via proxy. | Bloqueio de contas e sessões antigas. Janela de corte, snapshot, reconciliação e reautenticação conforme o plano. |
| 04 — Consolidar Automotive público (concluído) | Depende de 01; consumo de API depende de 02 e contrato/fonte aprovados. `apps/automotive-web`, tokens e cliente. | HTML estático institucional, catálogo equivalente e detalhes demonstrativos em Astro. Validação de rotas, SEO, teclado e 375/768/1024/1440 px. SSR e catálogo real após aprovação da fonte. | Regressão editorial e de indexação. Preservar Direção 2, URLs e opção de retornar à versão anterior. |
| 05 — Administração compartilhada (concluído localmente) | Depende de 03 e referência visual de 04. `apps/admin`, UI/temas e contratos. | SPA com login/logout central, seleção de organização, navegação proveniente das permissões, temas e testes HTTP/Chromium com fixtures isoladas. | Shell não pode conceder acesso. Manter rotas antigas até paridade de fluxo e rollback testado. |
| 06A — Domínio de estoque Automotive (concluído localmente) | Depende de 04/05. PostgreSQL, REST, permissões e regras comerciais. | Catálogos, rascunhos, estados comerciais, publicação com capa verificada, API pública e testes de isolamento. [Requisitos](../requirements/AUTOMOTIVE_INVENTORY.md) | A capa verificada é uma dependência do GOAL 07A para publicar estoque real. |
| 06B — Gestão de estoque no painel (concluído localmente) | Depende de 06A e aprovação do escopo visual. | Formulários, listagem, edição e ações autorizadas no painel compartilhado. | Sessões, revisões e falhas foram exercitadas via API e Chromium. [Fluxos](../requirements/AUTOMOTIVE_INVENTORY.md#painel-compartilhado) |
| 06C — Catálogo público com API (concluído localmente) | Depende de 06A, fonte de estoque aprovada e disponibilidade de mídia. Implementado em `apps/automotive-web`, rota same-origin de mídia e contratos públicos. | SSR Astro sob demanda, destaques, catálogo filtrável/paginado, detalhes, galeria, SEO local não indexável e bootstrap. Chromium e regressões PostgreSQL aprovados com fixtures isoladas. [Arquitetura](../architecture/PUBLIC_INVENTORY.md) · [Screenshots](../screenshots/goal06c/) | Direção 2, URLs, isolamento e visibilidade por requisição preservados. Sem publicação real nem domínio aprovado. |
| 07A — Mídia Automotive (concluído localmente) | Depende de 06A e 06B. | Upload de fotos, variantes WebP, capa, ordenação, entrega por visibilidade, reconciliação e restauração local. [Guia de mídia](../architecture/MEDIA_STORAGE.md) | Operação local validada com dados de teste. |
| 07B — Links Automotive | Aprovado; implementação e validação local concluídas. | Links manuais ordenáveis de publicações/Reels associados a veículos, validados por organização. | API, painel, renderização SSR, migration, suíte PostgreSQL/Chromium e capturas locais concluídas. |
| 07C — Contatos comerciais e conclusão Automotive | Concluído localmente em 2026-11-27. Depende de 06C/07A e da API de autenticação já existente. | Configuração comercial por organização, WhatsApp contextual, formulário público, leads persistidos e gestão administrativa; migrations, privacidade e QA Chromium. | Não migrar usuários automaticamente, não executar integrações externas e manter autenticação legado sem cutover. Política de retenção do negócio fica pendente antes de habilitar o formulário publicamente. |
| 07 — Fundação Martial Arts | Depende de 02/03/05 e aprovação de identidade, conteúdo, escopo e tratamento de dados. Site e módulos aprovados de modalidades, horários, matrícula e alunos. | Fluxo público e administrativo verificado, temas independentes, testes de escopo, dados privados e minimização para menores. | Dados pessoais e acesso cruzado. Isolar banco e módulo, manter reversão independente do Automotive. |
| 12 — Preparação de deploy (adiado) | Depende de serviços, domínios e operação aprovados. Compose prod, Caddy, Actions/GHCR e monitoramento. | Testar imagens versionadas, HTTPS, limites, health, permissões, restauração, rollback, rotas e dados privados. Deploy só com autorização específica. | Proxy, TLS e disponibilidade. Reverter refs imutáveis com estratégia de compatibilidade de dados e restauração ensaiada. |

### GOAL 08 — Descoberta visual Martial Arts

Concluído. A Direção 3 — Contemporary Tradition foi aprovada e fundamenta o site do GOAL 09. Os três estudos, imagens provisórias e respectivas capturas permanecem como registro da decisão, sem representar conteúdo institucional real. Ver [direções e referências](../design/MARTIAL_ARTS_DIRECTIONS.md) e [capturas](../screenshots/goal08/).

### GOAL 09 — Site público Martial Arts e Adminer

Concluído localmente: fundação do site público e Adminer implementados sob a Direção 3. O GOAL 10 estende o site com conteúdo dinâmico e acrescenta a gestão escolar; isso não reabre nem substitui o escopo histórico do GOAL 09. [Decisão visual](../design/MARTIAL_ARTS_DIRECTIONS.md) · [capturas](../screenshots/goal09/).

### GOAL 10 — Sistema de gestão Martial Arts

Concluído localmente; auditoria GOAL 11 encontrou requisito parcial de desconto familiar. Chromium autenticado publicou configurações, modalidade e turma e verificou atualização imediata do SSR; enviou solicitação experimental no site, converteu em aluno/matrícula, enviou/publicou foto e confirmou variante pública, criou/alterou sessão, marcou presença, realizou exame e promoção e percorreu plano, cobrança, pagamentos, estorno e relatório em PostgreSQL `_test`. Usuário instrutor limitado à turma atribuída recebeu negação nas rotas de gestão exercitadas. As correções e evidências históricas estão registradas em [estado atual](../PROJECT_STATUS.md#goal-10--sistema-de-gestão-martial-arts) e [requisitos/limites](../requirements/MARTIAL_ARTS_MANAGEMENT.md).

### GOAL 11 — Auditoria final, segurança, performance e QA

Auditoria local executada; na data da auditoria, o requisito familiar ainda estava ausente. Os resultados históricos de regressão estão na [matriz de aceite](../qa/FINAL_ACCEPTANCE.md).

### GOAL 11.1 — Descontos familiares e aceite funcional

Concluído localmente. Grupos financeiros por organização e descontos opcionais (desativados por padrão), elegibilidade mensal, modos todos/adicionais, preview, snapshot e precedência foram implementados. Migrations 014/015 aplicadas após validação isolada; integrações financeiras e auth/E2E Chromium passaram. Aceite funcional local **APTO**. Produção segue **NÃO APTO** por decisões de privacidade, retenção, conteúdo autorizado e infraestrutura. GOAL 12 permanece adiado.

### GOAL 12 — Adiado

Escopo não iniciado. Requer GOAL próprio aprovado; não iniciar automaticamente após o GOAL 10.

### GOAL 14A — Guara Motors

Concluído localmente: site Automotive personalizado e painel com gestão de marca escopada por organização, apresentação e mídia WebP; validações em `automotive_test` e Chromium. Direção 2, inventário e contatos existentes preservados. Perfil oficial e canal da bio registrados em [`ASSET_SOURCES.md`](../ASSET_SOURCES.md). Logo original, fotografias comerciais e dados de contato ainda precisam ser fornecidos/confirmados; capturas locais revelaram imagens existentes sem autorização confirmada, que precisam de revisão antes de uso comercial. Sem deploy ou alteração de dados do inventário.

### GOAL 14B — Expansão comercial e integração institucional

Implementação local cobre biblioteca de vídeo, depoimentos, vídeos em veículos, próximas chegadas, conversão para rascunhos, agenda e promoções opcionais. Migrations `automotive/009–013`, `core/011` e `martial-arts/032–034` aplicadas; checks/builds do workspace, 20 testes unitários da API, `inventory:test`, `auth:test`, integrações de vídeo/agenda/chegadas e readiness passaram. Chromium autenticado verificou agenda e suas transições, biblioteca externa, edição/publicação/remoção de vídeos, depoimentos e cross-promotion, além do envio público de interesse em fixture `_test`. MP4, retry e substituição continuam cobertos por integração, sem ciclo completo de upload no navegador. Vídeos institucionais, logos e fotos autorizadas permanecem pendentes; promoções ficam desativadas até fornecimento e autorização de ativos.

### GOAL 14B.2 — Galeria pública de vídeos

Implementado localmente: páginas públicas `/videos/` para Automotive e Martial Arts, filtros por categoria, navegação e limite de três vídeos por homepage. O painel edita categoria, ordem, destaque e posicionamentos da galeria/home sem duplicar arquivos nem substituir os vínculos contextuais. Migrations aditivas `automotive/014` e `martial-arts/035` preservam vídeos já publicados na homepage e não alteram registros operacionais. Checks/builds dos quatro pacotes, teste de contratos e integração em bancos `_test` passaram. Chromium verificou rotas públicas, resposta à interação, filtros, limite e deduplicação em 375/768/1440 px; capturas ficam em `../screenshots/goal14b2/`. Ver estado detalhado em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-14b2--galeria-pública-de-vídeos).

## GOAL 13C — Loja Martial Arts

Implementado e validado localmente. Catálogo, categorias, associação opcional por modalidade, variações, mídia, estoque, pedidos de retirada, caixa e integração financeira estão descritos no [guia da loja](../requirements/MARTIAL_ARTS_STORE.md). Fotografias autorizadas e operação SMTP permanecem fora deste GOAL.

## GOAL 13D — Operação Martial Arts

Melhorias em Financeiro, planos, graduações, avaliações iniciais e solicitações da loja. A validação de aceitação local e as condições para habilitar coleta sensível estão registradas no status do projeto e nos guias de Martial Arts.

## GOAL 15A — Modalidades fixas Martial Arts

Concluído localmente: Martial Arts Smoke oferece Krav Maga Bukan e Shen Zhen Tao como modalidades operacionais; a API, o banco e o Admin impedem modalidades e novos vínculos fora desse conjunto. O provisionamento é idempotente e mantém suporte genérico a múltiplas modalidades para outras organizações. A modalidade histórica “Teste” e seus vínculos permanecem preservados, sem transferência automática; decisões sobre classificação manual, foto antiga e conteúdo oficial aguardam a proprietária. O smoke manual do GOAL 14B.2 segue pendente.

## GOAL 15A.1 — Importação privada em lote de alunos

Importação de `.xlsx` e CSV UTF-8 com leitura e seleção no navegador, mapeamento reutilizável sem guardar valores da planilha, revisão antes da gravação e histórico por operador. Inclui operações em lote com prévia para modalidade, turma, plano e exportação sanitizada. Não cria cobranças, contas, e-mails, presenças ou exames. Ver escopo, limites, migration e validação em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15a1--importação-privada-em-lote-de-alunos) e procedimento em [`MARTIAL_ARTS_MANAGEMENT.md`](../requirements/MARTIAL_ARTS_MANAGEMENT.md#importação-em-lote-de-alunos--goal-15a1).

## GOAL 15A.2 — Inscrição controlada de alunos

Campanhas com link revogável, validade e limite de solicitações alimentam uma fila administrativa de revisão. A aprovação cria o cadastro do aluno somente após conferência de identidade; não cria conta, matrícula nem cobrança. Revisão e anonimização manual mantêm trilha de auditoria. Sem e-mail, login de aluno ou expurgo automático. Detalhes e validação: [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15a2--inscrição-controlada-de-alunos) e [`MARTIAL_ARTS_MANAGEMENT.md`](../requirements/MARTIAL_ARTS_MANAGEMENT.md#inscrição-controlada-de-alunos--goal-15a2).

## GOAL 15B.1 — Portal de autenticação de alunos e responsáveis

Concluído localmente. Convites revogáveis, autenticação central com sessões de portal isoladas, recuperação assistida, contas de alunos/responsáveis/pagadores e escopos separados por dependente. A autorização é revalidada no servidor. Sem SMTP, cadastro público irrestrito ou painel financeiro. Evidências e operação: [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b1--portal-de-autenticação-de-alunos-e-responsáveis) e [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md).
