# GOAL 11 — auditoria final e aceite local; reavaliação GOAL 11.1

**Data:** 2026-11-28 · **Ambiente:** desenvolvimento local · **Banco de validação:** Compose `*_test` e `*_restore_test`.

## Veredito

- **Aceite funcional local: APTO após GOAL 11.1.** O requisito familiar foi implementado como opção desativada por padrão, com percentual, mínimo e modo configuráveis, sem definir uma política comercial obrigatória. As regressões financeiras e a validação administrativa Chromium passaram em `_test`.
- **Produção: NÃO APTO.** Não há domínio/origem de produção aprovada, organizações e contatos comerciais reais autorizados, políticas de retenção/exclusão ou canal de privacidade definidos. Nenhum dado, domínio ou serviço de produção foi criado.

## Matriz Automotive

GOAL 11 registrou o estado na data da auditoria; GOAL 11.1 reavaliou somente a lacuna familiar e os módulos financeiros afetados. Os demais resultados históricos abaixo não foram repetidos.

| Área | Estado | Evidência |
| --- | --- | --- |
| Veículos, categorias, marcas, modelos e equipamentos | PASS | `inventory:test` em PostgreSQL `_test`; CRUD, categorias e isolamento. |
| Upload, ordenação, capa e publicação | PASS | Integração HTTP/PostgreSQL `inventory:test`; E2E administrativo histórico de 07C. |
| Homepage, catálogo SSR, busca/filtros, paginação e detalhes | PASS | `inventory:test`; smoke HTTP; evidência Chromium 07C. SSR consulta os endpoints públicos por requisição. |
| Galeria, fotos e bloqueio de veículo oculto/arquivado | PASS | `inventory:test`; teste de variantes e visibilidade. |
| Instagram/Reels | PASS | `test-social-links.mjs`/unit tests e inventário integrado; URLs são validadas e renderizadas apenas em veículo publicado. |
| Configuração comercial, WhatsApp e formulário | PASS | Integração PostgreSQL de contatos e E2E Chromium histórico 07C. Não há chamada automatizada ao WhatsApp. |
| Leads, deduplicação concorrente, rate limit, estados e isolamento | PASS | `integration-automotive-contacts.mjs`; uma submissão concorrente aceita, a outra recebe conflito. E2E de UI histórico 07C. |
| Estados reservado/vendido, oculto/arquivado e organização | PASS | `inventory:test`; campos públicos e mídia são limitados à organização autorizada. |

## Matriz Martial Arts

| Módulo/requisito | Estado | Evidência |
| --- | --- | --- |
| Conteúdo e configurações públicas | PASS | `test-school-content.mjs`; E2E Chromium escolar e SSR dinâmico. |
| Galeria, upload e autorização de mídia | PASS | `test-school-media.mjs`; E2E público/admin GOAL 10; recuperação de dump e variantes executada neste GOAL. |
| Modalidades e instrutores | PASS | E2E administrativo Chromium e testes de conteúdo/turmas. |
| Alunos, responsáveis e privacidade | PASS | `test-school-students.mjs`; E2E de matrícula e verificação de rotas privadas. |
| Turmas, schedules recorrentes e exceções | PASS | `test-school-classes.mjs`; E2E cria e edita exceção e confirma o SSR. |
| Múltiplas matrículas, capacidade e histórico | PASS | `test-school-enrollments.mjs`; teste de capacidade, duplicidade e histórico. |
| Presenças, correções e histórico | PASS | `test-school-attendance.mjs`; E2E de presença e sessão; acesso do instrutor limitado à turma atribuída. |
| Graduações por modalidade, histórico e exames/resultados | PASS | `test-school-progression.mjs`; E2E aprova participante e associa promoção ao exame. |
| Planos e geração recorrente idempotente | PASS | `test-school-finance.mjs`; E2E de plano, atribuição e cobrança. |
| Desconto individual justificado | PASS | Validação de centavos, motivo obrigatório e teste da cobrança recorrente. |
| Grupos e descontos familiares | PASS | `test-school-family-discounts.mjs`: organização, associação, desconto desativado, elegibilidade e mínimo, modos todos/adicionais, precedência, arredondamento, snapshot, idempotência, auditoria e cobrança anterior preservada. Chromium criou grupo e conferiu a prévia; o papel instrutor recebeu 403 em leituras e escritas. |
| Pagamentos, parciais, estornos, saldo e atraso | PASS | `test-school-finance.mjs`; novo `test-school-finance-concurrency.mjs`; E2E Chromium e relatório. |
| Integridade concorrente de pagamento/estorno | PASS | Duas requisições simultâneas: exatamente um pagamento ou estorno foi aceito; saldo e revisão mantidos. |
| Aulas experimentais, agendamento, presença e conversão | PASS | `test-school-inquiries.mjs`; conversão idempotente para aluno/matrícula; E2E Chromium. |
| Painel, permissões e isolamento organizacional | PASS | `test-school-dashboard.mjs`; `auth:test` em Chromium cobre organização, sessão e negação a instrutor. |
| Site público dinâmico e noindex local | PASS | E2E Chromium do fluxo autenticado e páginas SSR; teste público histórico em quatro larguras. |

## Achados de segurança e correções

- **Crítico/alto:** nenhum achado confirmado nesta revisão local. A revisão amostrou autenticação, revogação de sessão, Argon2id, cookies, CSRF/origem, RBAC no servidor, escopo organizacional, instrutor, dados financeiros, contratos públicos, SQL parametrizado, uploads e caminhos de mídia; as negações estão cobertas por testes de integração/E2E.
- **Baixo, corrigido:** `pnpm audit --prod` apontou `esbuild@0.27.7` transitivo via `tsx@4.21.0`. Atualizado `tsx` para `4.23.15` e lockfile; auditoria subsequente retornou “No known vulnerabilities found”.
- **Teste de regressão corrigido:** `packages/database/scripts/test-integration.mjs` esperava ledgers anteriores às migrations Core 005–007 e Martial Arts 002–013. Expectativas alinhadas aos SQL versionados; o teste voltou a passar em `_test`.
- **Comando de integração corrigido:** a imagem omite scripts de `apps/api` por `.dockerignore`; README agora monta `apps/api/scripts` e `apps/api/src` como somente leitura para os testes escolares.
- **Cobertura de integridade adicionada:** teste concorrente de pagamentos/estornos confirma os locks e a revisão otimista em PostgreSQL descartável.
- **Informativo:** Vite emite avisos de opções `esbuild` depreciadas; a bundle inicial do painel passa ligeiramente de 500 kB. Nenhum chunk artificial foi adicionado para apagar os avisos.

Não houve evidência de dados pessoais em respostas públicas durante os fluxos; os testes usaram nomes, organizações, contatos, arquivos e registros sintéticos. A revisão não equivale a pentest externo nem a aprovação jurídica.

## Banco, dinheiro e backup

- Migrations versionadas e checksum/ledger; `provision` repetido e `migrate` verificadas nos três bancos `_test`. Papéis migrator/runtime separados e sem DDL runtime foram validados por `test:integration`.
- As migrations Automotive legadas e gerenciadas foram aplicadas em bancos de teste isolados; nenhuma migration foi aplicada no PostgreSQL operacional durante esta auditoria.
- Valores escolares persistem em centavos inteiros. Geração recorrente usa unicidade/`ON CONFLICT`; pagamento e estorno bloqueiam cobrança e avançam a revisão dentro da transação. A nova corrida concorrente confirmou um vencedor e saldo correto.
- Aulas experimentais convertem sob lock organizacional e retornam a matrícula já criada quando repetidas. Presença duplica é bloqueada por chave/constraint e a correção recebe revisão.
- **Histórico reutilizado:** `docs/PROJECT_STATUS.md` registra três dumps de `_test` restaurados em destinos `_restore_test`, com ledgers, UUIDs, dados, timestamps e constraints comparados; restore repetido no mesmo destino foi recusado.
- **Mídia Automotive, histórico reutilizado:** `MEDIA_STORAGE.md` documenta hashes de 69 variantes e entrega HTTP de capa restaurada.
- **Mídia Martial Arts, GOAL 11:** fixture publicada criada em `martial_arts_test`, dump restaurado em `martial_arts_goal11_restore_test`; `main`, `medium` e `thumb` foram comparadas por referência, MIME, tamanho e SHA-256. Diretório, dump e arquivo de mídia locais de ensaio foram removidos; o banco restaurado permanece apenas no `postgres-test` em tmpfs até o encerramento desse container. A entrega HTTP restaurada não foi repetida; o E2E GOAL 10 verificou mídia escolar publicada separadamente.
- Backups coordenados exigem pausar escritas em banco e mídia. São locais e não substituem cópia externa cifrada, retenção aprovada ou ensaio periódico.

## Performance medida

| Artefato/medida | Resultado local |
| --- | --- |
| Admin JS, build de workspace na imagem browser-test | 509,98 kB bruto / 161,19 kB gzip; aviso Vite >500 kB permanece. |
| Admin JS, `pnpm --filter @platform/admin build` no container de desenvolvimento | 701,05 kB bruto / 214,68 kB gzip. Build bem-sucedido; diferença para browser-test não foi explicada. Ambos excedem o limite de aviso, sem chunk artificial. |
| Admin chunks de rota | 100,86 kB e 111,74 kB; galeria carregada sob demanda: 5,48 kB / 2,13 kB gzip. |
| Admin CSS | 18,55 kB / 4,85 kB gzip. |
| Automotive público | CSS 32.293 B / 6.996 B gzip; build não gerou arquivo JavaScript externo. |
| Martial Arts público | JavaScript 184.362 B / 57.630 B gzip; CSS 5.980 B / 1.851 B gzip. |
| Catálogo em servidor local de desenvolvimento | Duas amostras de sete GETs: medianas de 5,382 ms e 4,896 ms. São tempos de loopback, não benchmark de navegador, internet ou carga. |

Antes da auditoria, o registro da mídia mediu bundle inicial de 503,50 kB / 159,38 kB gzip; a build atual mede +1,88 kB bruto / +0,64 kB gzip. Não houve otimização material nesta auditoria. O painel já carrega módulos Automotive/Martial Arts e galeria por demanda; o excedente residual fica registrado para avaliação futura baseada em perfil de execução. Não houve medição de carga concorrente nem `EXPLAIN ANALYZE` de dados de produção.

## Privacidade e pendências de negócio

- Leads ficam no banco Automotive; alunos, responsáveis, presenças, graduação, consultas e financeiro ficam no banco `martial_arts`, acessíveis por permissões organizacionais. Não há endpoint público de consulta desses registros.
- Arquivar não apaga dados pessoais. Não existe retenção automática. O responsável deve definir prazo, operador/caminho autorizado para correção e exclusão, canal de privacidade e aviso aprovado antes de uso público.
- Fotografias, especialmente de menores, exigem autorização documentada. Não há assinatura/registro de consentimento de imagem implementado.
- O texto de privacidade já explica a finalidade do formulário, sem inscrição de marketing; revisão final e contato responsável permanecem decisões do negócio.
- Não declarar conformidade integral com LGPD a partir destes controles.

## Docker, Adminer e operação local

- `docker compose config --quiet` passou. A stack observada tinha Automotive `4321`, Martial Arts `4322`, Admin `5173`, API `3000` e Adminer `8080`, todos publicados somente em `127.0.0.1`; inspeção mostrou `5432/tcp: null` e nenhuma porta do PostgreSQL publicada.
- Adminer respondeu HTTP 200 em `http://localhost:8080`; `ADMINER_DEFAULT_SERVER=postgres`. Acesso a bancos foi validado historicamente via credenciais autorizadas. Nenhuma credencial é registrada neste documento.
- No momento da checagem: `/`, `/veiculos/`, Martial Arts `/`, Admin, `/health`, `/health/ready`, `/openapi.json` e Adminer retornaram 200. Readiness confirmou os três bancos.
- `bootstrap-local.sh` repetível e health foram exercitados anteriormente no GOAL 07C; nesta auditoria não foi reiniciado o volume operacional. A instância `_test` usa rede interna e tmpfs.

### Comandos para operação manual

Na raiz, com `.env` local já preenchido, o owner preserva o mesmo projeto Compose:

```bash
dc() { docker compose --env-file .env -p meuprojeto "$@"; }
bash infra/scripts/bootstrap-local.sh
dc ps
```

Para criar uma organização Automotive localmente, escolha UUID por decisão explícita do operador e configure o mesmo valor em `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` no `.env`:

```bash
read -rp "UUID autorizado da organização Automotive: " ORG
dc run --rm db-tools --filter @platform/database auth:provision organization "$ORG" automotive
dc run --rm db-tools --filter @platform/database auth:provision inventory-role manager
dc run --rm db-tools --filter @platform/database auth:provision user "$ORG" automotive_inventory_manager
dc up -d --wait
```

Para Martial Arts, escolha um UUID separado e configure `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID`:

```bash
read -rp "UUID autorizado da organização Martial Arts: " SCHOOL_ORG
dc run --rm db-tools --filter @platform/database auth:provision organization "$SCHOOL_ORG" martial_arts
dc run --rm db-tools --filter @platform/database auth:provision school-role owner
dc run --rm db-tools --filter @platform/database auth:provision user "$SCHOOL_ORG" martial_arts_owner
dc up -d --wait
```

A CLI solicita credenciais administrativas sem ecoar a senha. Entre em `http://admin.localhost:5173`, escolha a organização e cadastre informações aprovadas. Automotive: `/automotive/vehicles`, cadastre veículo, envie fotos autorizadas, selecione a capa e publique; confira `http://automotive.localhost:4321/veiculos/`. Martial Arts: `/martial-arts/settings`, publique somente conteúdo autorizado, cadastre modalidade, instrutor, aluno, turma e matrícula; a presença, cobranças e pagamentos ficam nas telas próprias. Nenhuma conta padrão existe. Adminer fica em `http://localhost:8080`, servidor `postgres`; escolha o banco correto e use somente uma credencial local autorizada. O procedimento de bootstrap, papéis e telas está detalhado em [README — Bootstrap local](../../README.md#bootstrap-no-wsl-ou-linux), [README — Automotive público](../../README.md#automotive-público) e [README — Martial Arts](../../README.md#martial-arts).

## Comandos e resultados deste GOAL

| Comando/ensaio | Resultado |
| --- | --- |
| Dockerfile `pnpm install --frozen-lockfile` durante `docker compose --profile test --profile browser run --build ... auth-browser` | Passou na etapa de build da imagem. |
| Repetição manual `pnpm install --frozen-lockfile` no container (`CI=true`) | Não completou: o registry retornou `EAI_AGAIN`; o container descartável foi removido. Checks seguintes rodaram com dependências da imagem instalada por lockfile. |
| `pnpm check` e `pnpm build` para os sete workspaces | Passou; Astro reportou zero erros/avisos de tipo. Builds emitiram somente os avisos Vite descritos acima. |
| `pnpm test` | Passou: 15 testes unitários da API, suites workspace e smoke HTTP. |
| `pnpm --filter @platform/database auth:test` em Chromium | Passou após aplicar migrations/provisionamento no `_test`; autenticou, testou organização/permissões, CRUD escolar e SSR, quatro viewports e logout/revogação. |
| `pnpm --filter @platform/database test:integration` | Passou após corrigir o ledger esperado stale. |
| `pnpm --filter @platform/database inventory:test` | Passou: HTTP, PostgreSQL, publicação, mídia, status, filtros e isolamento. |
| `test-school-finance.mjs`, `test-school-finance-concurrency.mjs`, `test-school-family-discounts.mjs` | Os três passaram sequencialmente no PostgreSQL `_test`; cobrem emissão manual, pagamentos/estornos concorrentes, regras familiares, isolamento, arredondamento e idempotência. Os 12 roteiros existentes continuam cobertos pela evidência GOAL 11. |
| `docker compose --profile test --profile browser run ... auth-browser` | Passou com login, criação do grupo familiar, preview, negações para instrutor, fluxo financeiro anterior e layouts Chromium; capturas foram inspecionadas. |
| Migrations Martial Arts 014 e 015 | Aplicadas e validadas em `martial_arts_test`; depois aplicadas ao banco local existente, sem reset nem exclusão de volume. |
| `integration-automotive-contacts.mjs` | Passou com `AUTH_SECRET` sintético e schemas `_test`: DTO, submissão, deduplicação, honeypot, limite, concorrência e isolamento. |
| `pnpm audit --prod` | Sem vulnerabilidades conhecidas após atualização de `tsx`. |
| Restauração de Martial Arts | Passou para dump e três variantes WebP; hashes, bytes e referências conferidos. |
| `docker compose config --quiet`, health/readiness/OpenAPI e HTTP local | Passaram; portas conforme seção Docker. |
| `git diff --check` | Passou antes da edição final deste documento; deve ser repetido no encerramento da alteração. |

**Evidência visual:** capturas Chromium sob `docs/screenshots/goal11/`, com fixtures marcadas `Fixture`, em tema claro/escuro e viewports de 375, 768, 1024 e 1440 px. `painel-375.png`, `goal10-financeiro-1440.png` e `erro-375.png` foram abertas e inspecionadas; a captura mobile não mostrou overflow e o estado de erro permaneceu controlado. Os fluxos e identidade anterior são documentados em `docs/screenshots/goal07c/` e `docs/screenshots/goal10/`.

## Arquivos alterados nesta auditoria

- `apps/api/package.json`, `pnpm-lock.yaml` — atualização transitiva corrigida.
- `apps/api/scripts/school-media-restore-validation.mjs` — recuperação escolar em destino isolado.
- `apps/api/scripts/test-school-finance-concurrency.mjs` — corrida de pagamento/estorno.
- `packages/database/scripts/test-integration.mjs` — expectations atuais de ledger.
- `packages/database/scripts/test-shared-admin.mjs` — viewports explícitos para capturas de 375 px.
- `README.md`, `docs/PROJECT_STATUS.md`, `docs/roadmap/ROADMAP.md`, `docs/architecture/MEDIA_STORAGE.md` e este relatório.
- Capturas de teste sintético em `docs/screenshots/goal11/`.

## Defeitos e limites remanescentes

1. O bundle inicial do painel continua acima do aviso Vite (>500 kB); o build deste GOAL foi 505,38 kB (160,02 kB gzip).
2. Avisos Vite sobre configuração `esbuild` depreciada permanecem.
3. Política de retenção/exclusão, contato de privacidade, conteúdo institucional/comercial aprovado, autorização de fotografias e origem pública continuam pendentes para produção.
4. Não foram executados teste de carga, auditoria externa de segurança, revisão jurídica, HTTPS ou operação de produção.

Capturas GOAL 11.1 do fluxo de grupo e prévia: `docs/screenshots/goal11_1/family-validated/`.

GOAL 12 continua adiado e não foi iniciado.
