# Roadmap

## GOAL 21 · Guara Motors

Expansão local de descoberta, estoque presencial, Radar, visitas, CRM, troca, propostas, fechamento, custos e publicação editorial. Core 023 e Automotive 020–021 aplicadas após validação isolada. Operação depende de permissões e curadoria. Homologação visual humana e implantação pendentes. GM-19 a GM-22 excluídas.

[Matriz das 26 ideias e presença](../GOAL_21.md) · [Testes e limites](../GOAL_21_RELATORIO.md)

## GOAL 20 · Continuação local

[Matriz das 48 ideias](../GOAL_20.md) · [Homologação e capturas](../GOAL_20_RELATORIO.md)

A continuação revisou as 24 lacunas e a reutilização do calendário. As migrations 074 a 078 foram preservadas. As aditivas 079 a 082 passaram em banco isolado antes do ambiente local, com conferência de 12 tabelas. A suíte geral do Portal e os cenários focados cobrem família, certificados, foto privada, documentos, inscrição em eventos, comunicação interna, chamada, três decisões de ciclo, pagamentos e editor. Sem publicação externa.

A experiência está disponível localmente. A matriz registra 27 implementações validadas, 20 com configuração operacional pendente e uma reutilização validada. Os cenários adicionais cobriram ausências, boas-vindas, exportação, capítulos de dois vídeos privados, preferências, graduações e filtros de horários. A aprovação visual humana continua pendente. A escola deve conferir autorizações, materiais, perfis, vínculos de certificados e preferências antes de ativar recursos opcionais. Não há autorização de produção.

## GOAL 19C · Currículo e progressão técnica

- [x] 19C.1 · Editor e versões de currículos vinculados à biblioteca privada e à graduação oficial.
- [x] 19C.2 · Avaliação individual e por técnica com histórico no portal e no painel.
- [x] 19C.3 · Preparação e liberação explícita para os exames existentes.

Implementação local. [Guia para a escola](../requirements/MARTIAL_ARTS_CURRICULUM.md).

## GOAL 19B — Graduações oficiais

- [x] Catálogos protegidos e provisionamento por organização, com preservação de referências e revisão de níveis antigos.
- [x] Prazos auditáveis, acompanhamento por turma e modalidade, acesso aos exames e evolução temporal no portal.
- [x] Kung Fu adulto e infantil compartilham a sequência. Os Dans permanecem sem configuração até confirmação da escola.

Consulte o [guia acadêmico](../requirements/MARTIAL_ARTS_MANAGEMENT.md) e o [guia do portal](../requirements/MARTIAL_ARTS_PORTAL.md).

## GOAL 16F — integridade e prontidão de banco (concluído tecnicamente em local/teste)

- [x] Conferir ledgers e checksums; migrations finais locais: Core 020, Automotive 019 e Martial Arts 062.
- [x] Auditar privilégios diretos, herdados, PUBLIC e default. Revogar privilégios runtime nos registries sem grants substitutos; manter defaults necessários para tabelas operacionais.
- [x] Adicionar salvaguarda direcionada ao provisionador e validar que reprovisionamento remove um grant indevido reintroduzido no `_test`.
- [x] Verificar em bancos `_test` limpos: provisionamento/migrations completos e repetidos, 24 operações de mutation negadas, DML normal permitido e tooling DEMO seed/check duas vezes via migrator.
- [x] Manter preview de cleanup sem apagar dados; validar plano agregado `_test` e recusa fail-closed diante de dependências locais sem ownership.
- [x] Corrigir seed Martial Arts para não gravar campos plaintext removidos; confirmar que os agregados das registries DEMO locais permanecem inalterados.
- [x] Documentar cobertura Drizzle incompleta como dívida técnica; migrations SQL são fonte de verdade. Nenhuma expansão Drizzle neste GOAL.
- [ ] Antes de produção, validar credenciais/provisionamento no ambiente alvo, recuperação de backup com keyring independente e consistência de backup de mídia.

Evidências e limitações em [`GOAL_16F_DATABASE_READINESS.md`](../qa/GOAL_16F_DATABASE_READINESS.md). Produção e cluster compartilhado de teste não foram modificados.

## GOAL 16E.2 — segurança de uploads privados PDF (concluído tecnicamente)

- [x] Adicionar migrations 060/061: atribuir `pending_scan` a PDFs existentes sem apagar/aprovar e tornar remoção de arquivos retomável; aplicar em `martial_arts_test` antes do banco local.
- [x] Validar estrutura e conteúdo PDF em worker limitado; integrar ClamAV interno com assinaturas persistentes/atualizadas, sem porta publicada nem upload privado externo.
- [x] Colocar arquivos em quarentena; bloquear acesso/publicação antes de aprovação; fail closed, retry autorizado e remoção resistente a conclusão obsoleta.
- [x] Passar casos sintéticos isolados de PDF válido, disfarçado/malformado/ativo, EICAR, indisponibilidade/timeout/retry, isolamento, publicação, acesso, remoção repetida/concorrente e retry de limpeza.
- [x] Aplicar 060/061 localmente após os testes; inventário local permaneceu em zero PDFs; Compose, ClamAV, worker e readiness prontos.
- [ ] Antes de produção, confirmar armazenamento/recuperação das assinaturas, acesso FreshClam, alertas de frescor/fila/falha e quotas do ambiente.

Limitações e evidências de implementação, testes, recurso e operação em [`GOAL_16E_SECURITY_PRIVACY.md`](../qa/GOAL_16E_SECURITY_PRIVACY.md#goal-16e2--uploads-privados-de-pdf-concluído-tecnicamente-produção-não-validada). Esta conclusão é local; nenhuma implantação externa foi feita.

## GOAL 16E.1 — proteção de dados sensíveis de alunos (concluído tecnicamente)

- [x] Criptografar contato de emergência e observações com AES-256-GCM/AAD e remover plaintext somente após backfill provado e validado.
- [x] Adicionar permissões dedicadas de observações sem grants automáticos; preservar autorização relacional existente para contato de emergência.
- [x] Validar em `martial_arts_test` valores sintéticos, múltiplas organizações, Unicode, nulos/vazios, paridade, isolamento, idempotência, retomada, falha fechada, concorrência e bloqueio de finalização incorreta.
- [x] Aplicar Core 019 e Martial 058/059 localmente depois da validação; digest do backup pré-migration coincidiu com os 91 alunos decifrados; baseline 91/31/91 preservada.
- [x] Validar endpoints autorizados/restritos, ficha genérica, exportação, Portal, auditoria sem payload; limpar fixtures de teste; configurar e validar keyring local protegido e recuperar a partir da cópia segura.
- [x] Compose/API prontos; readiness HTTP 200 com Core, Automotive e Martial Arts ativos.

O teste isolado sofreu uma execução inválida anterior; apenas `martial_arts_test`, explicitamente descartável e autorizado, foi reprovisionado. Nenhum banco operacional foi resetado e nenhum valor sensível foi exibido. Decisões da escola sobre finalidade, retenção e avisos, armazenamento de backup externo e validações de produção permanecem fora desta conclusão técnica. Consulte [`GOAL_16E_SECURITY_PRIVACY.md`](../qa/GOAL_16E_SECURITY_PRIVACY.md).

## GOAL 16E — prontidão de segurança e privacidade (auditoria técnica concluída)

- [x] Reutilizar evidências de autenticação, autorização, isolamento, portal, Radar e mídia já aprovadas, sem repetir as suítes completas.
- [x] Inspecionar dados sensíveis, uploads, endpoints públicos, configuração Docker local e arquivos rastreados.
- [x] Registrar achados e decisões pendentes em [`GOAL_16E_SECURITY_PRIVACY.md`](../qa/GOAL_16E_SECURITY_PRIVACY.md).
- [ ] A escola decidir sobre texto livre com possível dado de saúde, avisos, finalidades, direitos, retenção, responsáveis e imagens de menores; isso não é uma política definida por esta auditoria.
- [ ] Infraestrutura avaliar isolamento do FFmpeg, operação de produção do scanner PDF, gestão de segredos, proxy confiável, TLS, logs e recuperação antes de produção.

Esta conclusão é técnica e restrita ao código/evidência local disponível; não declara conformidade legal nem valida produção.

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

## GOAL 15B.2 — Painel acadêmico do portal

Concluído localmente. Dashboard acadêmico com matrículas, graduações registradas, turmas, horários e próxima aula; páginas de frequência e progressão filtráveis por modalidade. Consultas somente leitura revalidam o escopo do aluno em cada requisição e não expõem dados financeiros ou de saúde. Evidências, regra de frequência e limites em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b2--painel-acadêmico-do-portal) e instruções em [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md#goal-15b2--painel-acadêmico).

## GOAL 15B.2.1A — Planos e preços de mensalidade configuráveis

Concluído localmente: catálogo por modalidade com limites semanais independentes, público-alvo, preço único para planos combinados, situação e disponibilidade de novas matrículas. O Admin gerencia e filtra planos; o provisionamento inicial idempotente não altera preços administrados nem acordos financeiros existentes. Migration 041, PostgreSQL `_test`, Chromium autenticado, API/Admin locais e ofertas provisionadas estão documentados em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b21a--planos-e-preços-de-mensalidade-configuráveis) e [`MARTIAL_ARTS_MANAGEMENT.md`](../requirements/MARTIAL_ARTS_MANAGEMENT.md#planos-configuráveis--goal-15b21a).

## GOAL 15B.2.1B — Acordos, horários contratados e frequência

Concluído e aplicado localmente. Uma matrícula comercial fixa plano, preço acordado e vigência; contratos combinados mantêm matrículas acadêmicas independentes e uma única mensalidade. Horários semanais são selecionados por modalidade e guardados como snapshots. A frequência usa obrigações contratadas, exclui aulas extras e conta reposições contra a falta original. Matrículas e dados demo legados continuam preservados. Migration 043, Chromium escolar e do portal, seed idempotente, checks/builds e saúde local estão descritos em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b21b--acordos-horários-contratados-e-frequência), [`MARTIAL_ARTS_MANAGEMENT.md`](../requirements/MARTIAL_ARTS_MANAGEMENT.md#acordos-de-matrícula-e-horários-contratados--goal-15b21b) e [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md#frequência-e-horários-contratados--goal-15b21b).

## GOAL 15B.2.1C — Seleção de planos e solicitações contratuais

Concluído localmente: campanhas e importação aceitam propostas de plano e horários, com revisão; o portal recebe solicitações de pessoas explicitamente autorizadas. Migrations foram aplicadas localmente após teste isolado. Escopo e evidências em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b21c--seleção-de-planos-e-solicitações-contratuais).

## GOAL 15B.3 — Área financeira do portal

Concluído localmente: consulta somente leitura de acordos, cobranças, pagamentos e vendas explicitamente vinculadas, com autorização financeira separada da acadêmica. Limites do schema e política futura de elegibilidade de conteúdo estão descritos em [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md#área-financeira-e-histórico-da-loja--goal-15b3) e evidências em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b3--área-financeira-do-portal).

## GOAL 15B.4 — Avisos e notificações internas do portal

Concluído localmente. Admin publica avisos com público resolvido no servidor; o portal recebe notificações internas por conta e dependente, com leitura independente e acesso revalidado. Eventos acadêmicos, financeiros, contratuais e de retirada da loja usam deduplicação persistente e configurações por escola; a geração ocorre na leitura autenticada, sem worker ou envio externo. Migration aditiva `martial-arts/046`, Chromium em PostgreSQL `_test`, escopos, menor, revogação, dependentes e isolamento estão descritos em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15b4--avisos-e-notificações-internas-do-portal) e [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md#avisos-e-notificações--goal-15b4).

## GOAL 15C.1 — Biblioteca privada de treinamento

Implementação local da biblioteca privada em Administração e Minha biblioteca no portal. Inclui segmentação exata por modalidade/graduação, público etário e turma opcional, anexos protegidos e disponibilidade estudantil condicionada à política financeira do GOAL 15C.3. Ver arquitetura, migração, evidências e limitações em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15c1--biblioteca-privada-de-treinamento), [`MARTIAL_ARTS_MANAGEMENT.md`](../requirements/MARTIAL_ARTS_MANAGEMENT.md#biblioteca-privada-de-treinamento--goal-15c1) e [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md#biblioteca-privada-de-treinamento--goal-15c1).

## GOAL 15C.2 — Rotinas estruturadas de treinamento

Implementação local de rotinas com exercícios ordenados, referências privadas, segmentação por modalidade/graduação/audiência/turma e progresso autorrelatado com snapshots. A disponibilidade do portal depende da política de elegibilidade do GOAL 15C.3. Migration, autorização, validação e limitações em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15c2--rotinas-estruturadas-de-treinamento), [`MARTIAL_ARTS_MANAGEMENT.md`](../requirements/MARTIAL_ARTS_MANAGEMENT.md#rotinas-estruturadas-de-treinamento--goal-15c2) e [`MARTIAL_ARTS_PORTAL.md`](../requirements/MARTIAL_ARTS_PORTAL.md#rotinas-estruturadas-de-treinamento--goal-15c2).


## GOAL 15C.3 — Elegibilidade da biblioteca por mensalidade

Migration 049 e avaliação central por matrícula/modalidade, cobrança recorrente, pagamento e carência; biblioteca e rotinas revalidam o acesso em cada chamada. Configuração, prévia, isenções auditadas e privacidade financeira estão em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15c3--elegibilidade-da-biblioteca-por-mensalidade) e guias Martial Arts. A política inicia desativada até configuração explícita.

## GOAL 15C.4 — Avaliações acadêmicas e diário infantil

Implementação local de modelos configuráveis, avaliações com snapshots, feedback compartilhado, notas internas e Minha Evolução. Validação isolada e aplicação local registradas em PROJECT_STATUS.md.

## GOAL 15D — Conquistas verificadas

Conquistas configuráveis baseadas em registros oficiais e reconhecimentos manuais auditados. Administração e portal acadêmico mantêm escopos separados. O estado de implementação e a validação constam de `PROJECT_STATUS.md`.

## GOAL 15E.1 — Eventos escolares e participação verificada

Eventos administrativos, inscrições com capacidade e cobrança manual explícita, portal de eventos e presença confirmada/auditada. Estado, migrations, evidências e limitações em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15e1--eventos-escolares-e-participação-verificada).

## GOAL 15E.2 — Certificados digitais e verificação de autenticidade

Modelos, emissão individual/em lote com presença oficial, PDFs privados com QR, verificação pública com privacidade, portal do estudante, revogação e substituição. Implementação, migrations aplicadas e validação em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-15e2--certificados-digitais-e-verificação-de-autenticidade).

## GOAL 15E.3 — Estrutura de turmas da escola

A estrutura oficial tem Kung Fu Adulto, Kung Fu Infantil e Krav Maga. A mesma turma recebe alunos com diferentes limites semanais, com chamada por horário contratado. Consulte o mapeamento e a configuração pendente em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15e3--estrutura-de-turmas-da-escola).

## GOAL 15F — Carteirinha digital do aluno

Identificação privada no portal acadêmico com dados institucionais, modalidades, situação e graduação atual por modalidade. Consulte a disponibilidade e a validação em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15f--carteirinha-digital-do-aluno).

## GOAL 15G — Portal instalável e Web Push

PWA com escopo restrito ao portal, modo offline genérico e Web Push opcional com preferências por dispositivo. O processador usa registros oficiais e o histórico continua disponível independentemente do push. Consulte a [operação do portal](../requirements/MARTIAL_ARTS_PORTAL.md#instalação-e-notificações-push--goal-15g).

## GOAL 16A — Auditoria de prontidão

Concluído. O [relatório](../qa/GOAL_16A_READINESS.md) registra a verificação local de certificados, histórico Automotive e Docker, os defeitos priorizados, a configuração da escola e a sequência de correções e validações 16B–16G. Produção e refinamento visual continuam nos GOALs 12 e 17.

## GOAL 16B — Aceitação complementar Automotive (tecnicamente concluído)

Chromium na organização Automotive local confirmou veículo, estados comerciais e histórico; imagens, conversão de chegada, agendamento e mídia institucional passaram. O caminho de vídeo foi corrigido para a diferença real de schema entre Automotive e Martial Arts; links antigos que não passam no validador deixaram de derrubar a lista. Upload inválido, retry e substituição processada pelo worker atualizado passaram. O bloqueio anterior da remoção de upload processado era: PostgreSQL `video_media_check` impede o estado `removed` quando `source_key` foi consumido. A migration Automotive 018 foi autorizada separadamente e aplicada após validação isolada. Fixtures e arquivos GOAL16B foram limpos; nenhum registro operacional foi alterado. Adendo local: dois snapshots incompatíveis com o contrato do Admin causavam banners apesar de ambos endpoints responderem 200; o contrato agora aceita version/manufactureYear ausentes sem consultar veículo atual. Chromium confirmou busca, filtros, vazio, retry e 403 para o papel member sem permissões Automotive. O bloqueio de migration foi resolvido. Evidência e bloqueio em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-16b--aceitação-complementar-automotive-tecnicamente-concluído) e [`GOAL_16A_READINESS.md`](../qa/GOAL_16A_READINESS.md).

- **Conclusão do ciclo de vídeo:** migration Automotive 018 aplicada primeiro em `automotive_test` e depois no Automotive local, após os testes de integridade. Ordem de locks job → mídia alinhada em remoção, substituição e retry; tokens antigos são invalidados. Remoção repetida é idempotente. Chaves de tombstones permitem repetir limpeza; referências vivas compartilhadas são preservadas. Teste isolado de serviço + PostgreSQL passou substituição, retry, falha de limpeza/recuperação e 12 disputas concorrentes finalização/remoção, com limpeza integral das fixtures. Evidência e limites em [AUTOMOTIVE_VIDEO_REMOVAL.md](../architecture/AUTOMOTIVE_VIDEO_REMOVAL.md). Os banners de interessados permanecem corrigidos; evidência anterior reutilizada.

- **Aceitação final:** API HTTP 200 com os três bancos up; serviços locais saudáveis e worker reconstruído/iniciado. Zero jobs ou eventos órfãos no Automotive. TypeScript e 4/4 contratos de vídeo passaram. Conversão ffmpeg real, fluxos comerciais, Radar/WhatsApp e interessados reutilizam evidência anterior bem-sucedida. GOAL 16B tecnicamente concluído; aprovação visual permanece manual. Limite de recuperação: arquivos antigos sem referência após substituição são reconciliados no startup após 24 horas.

## GOAL 16C.0 — Correções P1 confirmadas

Concluído. A SQL já usava `display_order`. Chromium autenticado confirmou o `200` do proxy e igualdade do JSON com a API, carregamento React Query, filtragem por modalidade, seleção, criação/reabertura do evento e graduação persistida. A causa do aparente seletor vazio era o locator exato do teste, cujo nome acessível incluía as opções. PDFs sintéticos Unicode passaram extração integral, fonte DejaVu incorporada, rasterização, verificação de limites de página via bounding boxes, QR e autorização. O teste focado rodou em bancos `_test`; nenhuma migration ou registro operacional/demo foi alterado. Consulte [status](../PROJECT_STATUS.md#goal-16c0--correções-p1-confirmadas-concluído) e [auditoria](../qa/GOAL_16A_READINESS.md).

## GOAL 17A.1 — Auditoria visual e direções

Auditoria visual autenticada concluída e direção A+ refinada em uma única proposta, combinando o fundamento editorial A com densidade operacional B. A+ aguarda aprovação visual; sem alterações no produto. Consulte as [capturas e o protótipo A+](../design/goal17a1/a-plus/README.md) e o [relatório de auditoria](../design/goal17a1/README.md).

## GOAL 14C.1 + 14C.2 — Radar de Veículos

Concluído e validado no Docker local e nos bancos isolados. O [estado do projeto](../PROJECT_STATUS.md#goal-14c1--14c2--radar-de-veículos-concluído) registra a migration e as evidências já coletadas. A integração oficial de WhatsApp segue no GOAL 14C.3.

## GOAL 14C.3 + 14C.4 — WhatsApp oficial do Radar

Integração implementada localmente com envio real desativado. A habilitação operacional depende da conta, dos modelos aprovados, do webhook HTTPS e do faturamento. Consulte o [guia de configuração](../architecture/AUTOMOTIVE_RADAR_WHATSAPP.md).

## GOAL 17A.2 — Base visual compartilhada e shell do Admin

Base A+ concluída e aprovada visualmente. O Chromium confirmou o acesso autorizado ao Radar pelo menu Comercial e a separação entre consulta e configuração do WhatsApp. Os GOALs 17C e 17E permanecem como etapas futuras para aplicar a base às demais telas autorizadas de cada negócio. Consulte o [design system do Admin](../ADMIN_DESIGN_SYSTEM.md#base-compartilhada-a-goal-17a2).

## GOAL 17B — Redesign público Guara Motors

Tecnicamente concluído. A Direção 2 foi aplicada ao site público. Os fluxos de Radar, contato, consulta de veículo e agendamento passaram na organização Automotive local existente, com limpeza dos dados sintéticos e restauração da configuração original. Capturas Chromium em 1440, 768 e 390 px disponíveis para aprovação visual. Consulte o [estado do projeto](../PROJECT_STATUS.md#goal-17b--redesign-público-guara-motors-tecnicamente-concluído).

## GOAL 17C — Administração Guara Motors

Tecnicamente concluído. O painel e o Radar preenchido foram validados na organização existente. A integração do webhook passou no PostgreSQL isolado, com eventos Meta sintéticos, entrega desativada e limpeza confirmada. A aprovação visual segue com a usuária.

## GOAL 17D — Site público Shen Zhen Tao

Tecnicamente concluído. O site público foi validado na organização local configurada, incluindo inscrição controlada, aula experimental, catálogo, ficha, carrinho, retirada e consulta de disponibilidade. A limpeza dos dados sintéticos foi confirmada. A agenda e o catálogo originais continuam sem horários ou produtos elegíveis publicados. A aprovação visual permanece com a usuária.

## GOAL 17E.1 — Administração acadêmica e financeira

Tecnicamente concluído. A base A+ foi aplicada às áreas acadêmica e financeira sem alterar regras ou permissões. Chromium na organização local confirmou criação/vínculo sintético de aluno e responsável, pagamento manual e estorno; o papel instrutor existente permaneceu restrito, e a troca de organização continuou isolada. A suíte Chromium/PostgreSQL `_test` cobriu horários, acordos, frequência, financeiro, progressão e negativas. Fixtures recentes foram limpas e verificadas. Capturas desktop/tablet/mobile e claro/escuro estão em [`screenshots/goal17e1/`](../screenshots/goal17e1/). A aprovação visual permanece com a usuária; limites e evidências em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-17e1--concluído-tecnicamente-aprovação-visual-pendente).

## GOAL 17E.2 — Treinamento, progressão e eventos

Tecnicamente concluído. Biblioteca, rotinas, avaliações, conquistas, eventos e certificados reutilizam A+ e Contemporary Tradition. O Chromium autenticado na organização Martial Arts local abriu as seis telas e suas abas e formulários; a matriz 1440/768/390 em claro/escuro não apresentou overflow nem erro de API. Os formulários locais foram cancelados sem gravar dados. As validações anteriores de mutação de backend em PostgreSQL `_test` foram reutilizadas; escopo, evidências, estado vazio local e limites estão em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-17e2--concluído-tecnicamente-aprovação-visual-pendente). Capturas: [`screenshots/goal17e2/`](../screenshots/goal17e2/) e [índice de imagens](../screenshots/goal17e2/README.md). A aprovação visual permanece com a usuária.

## GOAL 17E.3 — Loja, comunicação e conteúdo institucional

Tecnicamente concluído. Produtos, categorias, estoque, pedidos e vendas; avisos e preferências de notificação; galeria, vídeos, promoção institucional; e administração do portal foram refinados com A+ e Contemporary Tradition. Chromium autenticado validou as rotas reais em `Martial Arts Smoke`, abas e detalhes somente leitura, prévia de público e 48 capturas em 1440/768/390 px nos dois temas, sem overflow. Uma consulta de público foi alinhada ao campo `classes.active` existente, sem migration. Nenhum dado ou configuração da organização foi alterado; push permaneceu desativado. Consulte as [evidências e limites](../PROJECT_STATUS.md#goal-17e3--concluído-tecnicamente-aprovação-visual-pendente), as [capturas](../screenshots/goal17e3/README.md) e o [design administrativo](../ADMIN_DESIGN_SYSTEM.md#loja-comunicação-e-conteúdo-institucional--goal-17e3). A aprovação visual permanece com a usuária.

## GOAL 17F — Portal do aluno e PWA

Tecnicamente concluído; revisão visual com a usuária. Shell responsivo e temas A+/Contemporary Tradition aplicados ao portal autenticado. Chromium validou contas locais autorizadas e restritas, rotas acadêmicas, financeiras e de notificações, encerramento normal de sessão, cache privado `no-store` e 0 overflow em 1440/768/390 px. Push permaneceu desligado; não houve envio externo. As notificações automáticas materializadas durante a leitura foram removidas por IDs exatos e as 18 anteriores foram preservadas. A política de service worker/PWA permaneceu inalterada e reutilizou a evidência anterior do GOAL 15G. [Status, checks e limites](../PROJECT_STATUS.md#goal-17f--portal-do-aluno-e-pwa-concluído-tecnicamente-aprovação-visual-pendente) e [capturas Chromium](../screenshots/goal17f/README.md).

## GOAL 16D — Aceitação complementar do portal do aluno

Concluído tecnicamente. Chromium na organização local validou Admin→Portal: convite/ativação sintéticos, escopo acadêmico permitido, financeiro negado sem grant, aviso direcionado publicado e lido, e logout. Fixtures e sessões foram removidas e conferidas. Os demais fluxos reutilizam evidência anterior dos GOALs 15B–15G, 16C e 17F. A biblioteca local continua desligada e sem vídeos privados prontos; a configuração não foi alterada. Push externo permanece desligado. [Relatório de aceitação, evidências e limites](../qa/GOAL_16D_ACCEPTANCE.md).

## GOAL 16C — Aceitação complementar Martial Arts (tecnicamente concluído)

Revisão de evidências iniciada; 17E.1 e 15B–15E fornecem mutações reutilizáveis, enquanto abertura de telas 17E.2/17E.3 não comprova submissão. Probe sintético revertido em martial_arts_test confirmou SQLSTATE 23514 ao remover vídeo processado sem source_key; zero resíduos. A correção requer migration Martial Arts separadamente autorizada. Estorno específico de evento e reconciliação de formulários seguem pendentes. Evidência em docs/qa/GOAL_16C_ACCEPTANCE.md.

GOAL 16C: teste focado de evento pago passou em martial_arts_test — aprovação, pagamento manual, cancelamento preservando cobrança, estorno, duplicidade rejeitada, auditoria única e cobrança independente inalterada. Limpeza final confirmada (zero alunos/eventos sintéticos). Submissões do Admin redesenhado e mídia continuam pendentes; migration Martial Arts ainda aguarda autorização.

GOAL 16C: formulário real de avisos validado em Martial Arts Smoke — rascunho/publicação/arquivo 201. Corrigido 503 ao arquivar publicado: serviço agora limpa published_at conforme constraint vigente (23514 portal_announcements_check1). Público exclusivo sintético sem conta gerou zero notificações. Limpeza confirmou zero alunos/avisos sintéticos; TypeScript da API e diff-check passaram. Materiais, rotinas e demais lacunas de submissão seguem em investigação; migration de vídeo continua pendente de autorização.

GOAL 16C: Chromium local validou categoria/material privado textual e rotina com alvo, dois exercícios e inversão de ordem persistida. Salvamento, publicação, retirada e arquivo retornaram 201; política de acesso preservada. Limpeza por registros sintéticos confirmou zero rotinas, materiais e categorias. Readiness: três bancos up. Permanecem lacunas de avaliações/conquistas, loja/mídia pública e migration de vídeo ainda sem autorização separada. Evidência: docs/qa/GOAL_16C_ACCEPTANCE.md.

GOAL 16C: ordem job → vídeo alinhada também em retry/remoção de vídeo privado. Teste focado em martial_arts_test passou retry, remoção concorrente com falha tardia e rejeição de conclusão obsoleta; fixtures/arquivos limpos, TypeScript passou. Formulários de conquistas/modelo de avaliação seguem pendentes: preflight respeitou limitador ativo e não tentou novo login. Expiração automática aguardada; contadores inalterados.

GOAL 16C: defeito confirmado de submit corrigido em conquistas e avaliação individual (Button compartilhado usa type=button; ações de envio agora declaram submit). Chromium local passou definição de conquista 201/200 e modelo de avaliação 201/200 com critério persistido; fixtures limpas e Admin TypeScript passou. Reconhecimento manual e avaliação individual ainda exigem regressão dos controles corrigidos. Limitador expirou normalmente; nenhum contador alterado.

GOAL 16C: regressão real local de reconhecimento manual 201, revogação auditada 200, avaliação individual 201 e correção/publicação/retirada 200 passou. Galeria: upload 201, publicação/remover 200; registros e três variantes sintéticas limpos. Matriz de evidências consolidada em docs/qa/GOAL_16C_ACCEPTANCE.md. Sessão do browser de galeria interrompido ficou para expiração normal, sem revogar sessões preexistentes. Bloqueio técnico restante: remoção de vídeo processado Martial Arts exige migration separadamente autorizada; autorização continua pendente.

### GOAL 16C — bloqueio de vídeo resolvido com autorização separada

Migration Martial Arts 057 reutiliza a constraint Automotive 018, após comparação
com 032/047: visibility público/privado preservado; upload em fila continua
exigindo original. Aplicada primeiro em martial_arts_test; os dois escopos passaram
remoção processada/idempotente, substituição, retry, referências compartilhadas,
falha/recuperação de limpeza e 12 corridas finalização/remoção por escopo. Jobs
obsoletos não restauraram tombstones. Fixtures, eventos, jobs e arquivos isolados
foram limpos. TypeScript passou. Só então 057 foi aplicada localmente: hash integral
dos metadados de vídeo idêntico, 6 eventos preservados, zero jobs ativos e zero
jobs/eventos órfãos. Nenhum conteúdo operacional/DEMO removido. A sessão de teste
interrompida permanece para expiração normal. Evidências completas e limites em
GOAL_16C_ACCEPTANCE.md; worker reconstruído e recriado; readiness final HTTP 200 com os três bancos up, serviços locais saudáveis. Push externo permanece desativado. GOAL 16C tecnicamente concluído; aprovação visual é manual. Limitação de recuperação de arquivos sem referência: reconciliação no startup após 24 horas.

## GOAL 16G — Performance, otimização e SEO (tecnicamente concluído)

Separadas por carregamento sob demanda as telas do Admin Martial Arts: rota 499,12 → 163,99 kB (116,21 → 44,98 kB gzip). Corrigida a API Zod depreciada em `martial-arts-web/src/lib/live.ts`. Adendo corrigiu os dois erros de tipos no Portal: prop `onSelect` obsoleta removida e token CSRF capturado após o guard para uso no logout assíncrono. Astro check passou nesta validação local (73 arquivos; zero erros/avisos/hints). A validação nullable da promoção institucional Martial Arts passou com resposta sintética e a homepage local respeitou configuração desativada. Permanecem os avisos Vite deprecatórios e o aviso Admin de chunk inicial >500 kB. Revisão confirmou SEO não indexável enquanto domínio/GOAL 12 estiver pendente e preservação do cache privado do Portal. Métricas de API/sites/recursos e limites em [relatório de validação](../qa/GOAL_16G_PERFORMANCE_SEO.md).

## GOAL 18A — identidade visual oficial (implementação tecnicamente concluída)

- [x] Receber e inspecionar os seis JPEGs originais; preservar arquivos intactos.
- [x] Produzir variantes otimizadas WebP/PNG, favicon e PWA sem distorção, redesenho ou recorte inseguro.
- [x] Integrar Shen Zhen Tao como marca escolar primária, Bukan somente na modalidade Krav Maga e Guara Motors por organização, preservando branding genérico e configuração Automotive existente.
- [x] Validar Admin de promoção Martial Arts sem vídeo associado; regressão real local corrigida e já passou: nullable para Martial Arts, schema Automotive preservado.
- [x] Capturar Chromium local das interfaces públicas, modalidade, Portal/login e Admin genérico; executar checks/builds focados.
- [x] Integrar as marcas nos sites públicos, Portal, login, favicon/PWA, modalidade, certificados novos e seletor de organização do Admin, mantendo identidade genérica antes da seleção.

Implementação e checks técnicos estão concluídos; evidências e mapeamento em [`GOAL_18A_BRAND_IDENTITY.md`](../qa/GOAL_18A_BRAND_IDENTITY.md). A validação visual autenticada do Admin e a revisão final da proprietária ficam para GOAL 18C.

## GOAL 18C — revisão visual final e validação autenticada do Admin (pendente)

- [ ] Validar branding Automotive e Martial Arts no Admin autenticado.
- [ ] Validar troca de organização e confirmar identidade correspondente em cada contexto.
- [ ] Validar temas claro e escuro.
- [ ] Validar renderização dos logos em desktop e mobile.
- [ ] Validar precedência do logo enviado/configurado pela organização.
- [ ] Registrar aprovação visual manual da proprietária.

Nenhum desses checks autenticados/visuais do Admin foi declarado como passado em GOAL 18A. Os serviços web locais permanecem disponíveis para essa revisão.

## GOAL 18B — imagens institucionais (tecnicamente concluído; revisão Admin pendente)

Auditamos recursos e lacunas antes da implementação. Martial Arts passou a reutilizar a galeria autorizada para imagens opcionais do hero, Sobre e aula experimental; referências são organizacionais, mídia deve estar publicada e fallback existente é preservado. Automotive manteve logo/hero/institucional existentes; não foi criado slot novo para agendamento, atualmente desativado localmente. Migration 063 passou em transação no `_test` e foi aplicada localmente após 062 já estar aplicada. Contrato público e fallback local retornaram HTTP 200; Admin/Astro/API checks e 8 testes focados passaram. Não houve upload nem alteração de imagens existentes. Evidências, dimensão recomendada, ativos autorizados necessários e limites em [`GOAL_18B_INSTITUTIONAL_IMAGE_AUDIT.md`](../qa/GOAL_18B_INSTITUTIONAL_IMAGE_AUDIT.md). Nenhuma inspeção visual autenticada do Admin foi declarada; GOAL 18C continua responsável por essa etapa.


## GOAL 18C.1 — Guara Motors público, primeira etapa em revisão

Homepage e catálogo integrados ao Astro e ao estoque publicado, seguindo a referência 01 e os protótipos do kit aprovado. A revisão manual dessas duas páginas é a etapa de aprovação antes de estender a direção a outras rotas Automotive. Capturas em [goal18c1](../screenshots/goal18c1/) e diretrizes em [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md).

**Adendo 18C.1.** As seções Próximas chegadas, Sobre a concessionária e Vídeos seguem o kit `guara-secoes-18c1.zip`. O Chromium local confirmou três chegadas e um vídeo publicado, sem overflow a 1440 e 390 px. A versão com três cards de vídeo foi conferida duplicando o card apenas no DOM do navegador. Capturas da homepage real em [desktop](../screenshots/goal18c1/secoes-1440.png) e [mobile](../screenshots/goal18c1/secoes-390.png). A aprovação manual continua pendente.

**Adendo de páginas internas 18C.1.** A ficha do veículo, o agendamento, a biblioteca e o rodapé seguem o kit `guara-paginas-18c1.zip`. Radar, chegadas, contato e privacidade usam a mesma base comercial. Chromium local passou em 1440 e 390 px para home, catálogo e rotas internas, incluindo ampliação da foto, filtro vazio na biblioteca e veículo inexistente (404). A agenda local desativada manteve HTTP 503 e não apresentou formulário. Astro check, build e diff-check passaram. Capturas da ficha, visita e biblioteca incluem o rodapé compartilhado em [goal18c1](../screenshots/goal18c1/). Revisão visual da proprietária pendente.

**Agendamento 18C.1.** A organização Automotive local não tem registro em `visit_schedule_settings`. O endpoint público responde 200 com `enabled=false` e valores padrão. Para habilitar, use Comercial → Agendamentos → Configurar horários e disponibilidade com permissão `automotive.visits.manage`. Informe o expediente real, ajuste os limites e marque Agendamento público habilitado antes de salvar. A tela pública oferece canais de contato e catálogo quando desativada. Quando habilitada, separa data e horário em Brasília. As opções seguem o expediente e os limites da configuração. A equipe continua responsável por confirmar o horário e a capacidade.

**Revisão final 18C.1.** O agendamento foi aceito e segue desativado até configuração do expediente pela proprietária. Contato do cabeçalho e do rodapé aponta para a página existente. A revisão final alinhou promoção institucional, depoimentos, chegadas, canais de contato e estados vazios e de feedback à base comercial. Chromium passou em dez cenários públicos a 1440 e 390 px, incluindo catálogo sem resultados, ficha inexistente e categoria de vídeo vazia. A aprovação visual manual permanece com a proprietária.

**Temas públicos Automotive.** Alternância clara/escura implementada no GOAL 18C.1. Validação local em dez rotas ou estados, nos dois temas e nas duas larguras. [Capturas](../screenshots/goal18c1/theme/) e [design system](../DESIGN_SYSTEM.md#tema-público-automotive--goal-18c1). Revisão visual com a proprietária.

**GOAL 18C.1 encerrado.** Aprovação visual Automotive registrada pela proprietária e validação técnica concluída.

## GOAL 18C.2 — Martial Arts público em revisão

Primeira etapa pronta para aprovação manual. Home e modalidades seguem a referência 02 do kit. Cabeçalho, rodapé e temas claro/escuro conferidos em 1440 e 390 px, com três turmas em duas modalidades. [Capturas](../screenshots/goal18c2/) e [direção visual](../design/MARTIAL_ARTS_DIRECTIONS.md#goal-18c2). A extensão às demais rotas públicas aguarda aprovação.

**Adendo 18C.2.** A extensão às páginas internas foi implementada com base no kit `shen-paginas-18c2.zip`. Tema público compartilhado, páginas institucionais, modalidades, mídia, contato, aula experimental e loja conferidos nos dois temas. Portal e fluxo privado de inscrição seguem com seus layouts próprios. [Capturas das páginas internas](../screenshots/goal18c2/internas/). Aprovação visual final pendente.

**GOAL 18C — Navegação pública.** Modelo C implementado nas duas marcas. Bloco de rotas principais, menu Mais, menu móvel, realce da rota atual, cabeçalho fixo e ações de agendamento e Portal. Checks e builds dos dois sites passaram. [Capturas locais](../screenshots/goal18c-navigation/) disponíveis para aprovação manual.

## GOAL 18C.3A — Portal do Aluno em revisão visual

Primeira etapa implementada: tema, navegação autenticada, painel e login. Evidência local em [capturas](../screenshots/goal18c3a/). A revisão das demais telas do Portal segue após aprovação manual.
