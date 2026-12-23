# Reorganização administrativa da Shen Zhen Tao

## Resultado executivo

Painel escolar integrado localmente em doze destinos para o perfil completo. O menu de cada operador segue suas permissões. As fases 00 a 09 têm alterações ou reaproveitamento registrados. A fase 10 tem validação local focada. O aceite operacional, a ativação de automações e a aprovação visual permanecem pendentes. Este relatório separa a abertura de uma tela no navegador da execução completa de um fluxo.

Consulte [Início](screenshots/shen-admin/inicio-1440.png), [Turmas](screenshots/shen-admin/classes-1440.png), [Alunos no celular](screenshots/shen-admin/students-390.png), [Presenças](screenshots/shen-admin/attendance-390.png), [Portal](screenshots/shen-admin/portal-checkin.png), [Configurações](screenshots/shen-admin/configuration-1440.png), [Comunicação](screenshots/shen-admin/announcements-390.png) e [retirada concluída](screenshots/shen-admin/painel-pedido-concluido.png). Os registros são sintéticos.

## Fase 00 · inventário anterior às mudanças

O painel React/Vite carrega SchoolRoutes sob /martial-arts. O Shell compartilha a barra, a busca e o menu móvel com Automotive. A lista schoolLinks controla a descoberta das funções, há verificações por rota e a API Nest/Fastify valida sessão, organização, permissão e CSRF. O estado remoto usa TanStack Query. Os controladores de gestão em apps/api/src/modules/martial-arts recebem a organização no caminho /admin/martial-arts/{organizationId}. Os serviços usam PostgreSQL e SQL versionado. Última migration escolar encontrada no repositório, 082. Não presumir que o ledger instalado esteja atualizado.

A listagem inicial contém 32 destinos escolares sujeitos a permissões, além de Início e acessos de plataforma. Preservar as rotas, compor as áreas a partir dos destinos permitidos e selecionar o primeiro disponível. Separar catálogo de busca, abas e menu. Levar Usuários e acessos à conta do administrador de plataforma. Não alterar o menu Automotive. O vínculo turma–matrícula usa enrollment_classes. Um horário em class_sessions não define uma turma. Dados de demonstração têm registro próprio desde 042. Não classificar alunos ou turmas por texto, nem consultar dados pessoais para a auditoria.

## Matriz de impacto

Os caminhos identificam a página atual sob /martial-arts e os domínios correspondentes. UI indica alteração no painel. API inclui validação de contratos, escopos e paginação. Na auditoria inicial, a decisão 19 indicou necessidade de persistência. Após a leitura do complemento, as decisões 07, 24 e 25 também exigiram migrations. A coluna final registra o resultado posterior à implementação.

**Evidências.** U cobre unidades e mapa de navegação. N verifica abertura, links e largura no Chromium. T, G, V e Q são fluxos Chromium de turmas, gestão, vendas e Portal. J cobre automação e vínculos em PostgreSQL. F, I, E, M, L e P são integrações de frequência, interessados, exames, mídia, Loja e concorrência financeira. A fase 10 detalha a cobertura.

|Nº|Origem → destino|Camada e dependência|Risco e verificação|Resultado, evidência e limites|
|---|---|---|---|---|
|01|students → Alunos|UI e API, students.read e guardians.read|Filtrar antes da paginação|Integrado · students, context. T, N, J. A ficha usa seções e atalhos autorizados.|
|02|students/registrations → Cadastros|UI, students/registrations.service|Manter campanhas e solicitações|Reutilizado · painel de solicitações e campanhas. N. Aprovação não repetida.|
|03|enrollments → aluno e turma|UI e API, matrículas e acordos|Preservar vigência e histórico|Integrado · contexto aluno/turma em enrollments, uma matrícula. T, G, J.|
|04|disciplines → Configurações|UI, content|Permissão de leitura|Integrado · card e aba de graduação em areas. N.|
|05|instructors → Equipe|UI, content|Vínculos de professores|Integrado · instructors sem mudança de direitos. N, T. Sem edição de permissões.|
|06|classes → Turmas|UI e API, classes|Um card por turma e detalhe por ID|Integrado · classes agrupa horários e histórico por ID. T, N. Turmas inativas identificadas.|
|07|attendance → Presenças|UI e API, attendance e credit-query|Sessões oficiais, restrições por professor e reposições. Nenhum check-in obrigatório identificado|Integrado · API, Portal e 083. J, Q, F, G. Ativação pendente. Correção manual em vez de reabrir o QR.|
|08|academic-assessments → ficha e turma|UI, graduation.manage|Histórico do aluno selecionado|Integrado · academic-assessments por aluno e curriculum-board por turma. N. Sem repetir avaliação coletiva completa.|
|09|achievements → ficha|UI, achievements|Evidência oficial|Integrado · achievements com seleção de aluno. N. Não há fila de aprovação no modelo atual. Sem repetir concessão.|
|10|graduation → configuração e histórico|UI, progression|Separar níveis e consulta por aluno|Integrado · progression com contexto de aluno e níveis por modalidade. G, E. URL histórica compartilhada.|
|11|exams → Eventos|UI, progression|Vínculos de exame|Integrado · exams no grupo Eventos. G, E. Confirmação explícita.|
|12|plans → Financeiro|UI, plans.read|Não alterar preço contratado|Integrado · plans no Financeiro. G. Acordos anteriores preservados.|
|13|finance → Financeiro|UI e API, finance|Preservar recebimentos e permissões|Integrado · finance usa a mesma cobrança a partir da ficha. G, L, P. Caixa com escopo de vendas.|
|14|reports → Financeiro e relatórios locais|UI, reports.read|Distinguir do mapa de presença e resumo da loja|Integrado · reports, mapa de frequência e resumo da loja. N, F, L. Exportações não repetidas.|
|15|curricula → Treinamento|UI, training-library|Permissões atribuídas e versões|Integrado · curricula com filtros compartilhados. N. Sem novo currículo.|
|16|training-library → Treinamento|UI, training-library|Manter mídia privada|Integrado · training-library com escopos existentes. N. Sem revalidar toda a biblioteca privada.|
|17|training-routines → Rotinas marciais|UI, training-library|Preservar URL|Integrado · training-routines com novo rótulo. N. Sequências e históricos preservados.|
|18|events → Eventos|UI, events|Participantes e divulgação|Integrado · events com data e período. N, Q. Calendário por seletor de data. Sem repetir todas as inscrições.|
|19|certificates → recebimento textual|UI e API, migration aditiva 084|Emissão digital e modelos existentes em 054 e 055, vínculos de graduação em 082. Preservar acervo|Integrado · receipts e API 084. N, J. Somente registros textuais. Documentos legados preservados.|
|20|store/products → Loja|UI, store/catalog|Primeiro destino autorizado|Integrado · produtos como destino padrão de Loja. N, V.|
|21|store/categories → catálogo|UI, store/catalog|Não ampliar gestão|Integrado · Actions do catálogo e URL de categorias. N, V.|
|22|store/inventory → catálogo|UI, inventory e order-reservations|Conferir baixa e estorno sem duplicar|Reutilizado e integrado · inventory, sales e order-reservations. L, V. Sem nova política de reserva.|
|23|store/sales → Loja|UI e API, sales e finance|Verificar cobrança por venda e pagamentos únicos|Integrado · sales, finance/receipts e painel. L, V, P. Vendas sem cobrança dependem de store.sales.read no consolidado.|
|24|store/orders → Loja|UI e API, order-submission e sales|Retirada e reserva|Integrado · store-orders e 086. L, V. Solicitação pública acessível pelo Portal, sem associar identidade por telefone.|
|25|announcements → Comunicação|UI e API, portal/announcements.service|Respeitar preferências e destinatários|Integrado · announcements e 085. N, Q. Novos eventos sob opt-in. Sem envios externos.|
|26|inquiries → Interessados|UI e API, inquiries|Conversão explícita e privacidade|Integrado · inquiries valida início real. I, J, G. Conversão explícita.|
|27|gallery → Site institucional|UI, media|Publicação e permissão|Reutilizado · gallery na central do site. N, M. Sem publicar mídia real.|
|28|videos → Site institucional|UI, VideoManager|Preservar upload e processamento|Reutilizado · videos na central do site. N. Sem novo upload institucional nem alteração dos três MP4.|
|29|cross-promotion → oculto|UI, configuração persistida|Excluir do menu e da busca escolar|Oculto · routes, navigation e homepage escolar. U, N e revisão de código. Configuração mantida.|
|30|portal-access → Portal do aluno|UI, portal|Preservar contratos e escopos|Integrado · portal-access, links e acesso autenticado. N, Q. Sem personificação administrativa.|
|31|settings → Configurações|UI, settings e conteúdo|Exibir apenas cards autorizados|Integrado · Configuration em areas.tsx. U, N. Sem controles simulados para Auditoria e Sistema.|

## Estratégia

Baseline inicial do Admin com pnpm test:unit, 15 aprovados. Validar mapa de rotas com perfis completos e parciais, testes do Admin, checks e build dos módulos afetados, navegação móvel e desktop no Chromium. Usar apenas bancos isolados _test para escritas de teste. As suítes escolares existentes incluem test-school-management-browser, test-school-class-browser e test-school-store-browser. Separar resultados executados de evidência anterior. O complemento recebido define a janela de check-in, elegibilidade e encerramento. A automação requer persistência incremental, proteção contra reexecução e ativação explícita, sem retroagir.

## Fase 01

O mapa schoolAreas organiza destinos permitidos em onze áreas mais Início. Busca e atalhos continuam filtrados. O acesso de plataforma passou para o menu da conta escolar. As rotas de trabalho mantêm os guards. Loja abre no primeiro destino autorizado, com prioridade para produtos. Configurações ganhou central própria e o editor editorial está no site. Check do Admin e dois testes do mapa passaram. A validação em navegador está na homologação integrada.

## Fases 02 e 03

Filtros de matrícula e compra no servidor e na interface. Ficha com ações autorizadas, frequência geral e registros recentes. Cards usam agregados da turma, sem criar turmas por horário. Busca e conversão mantêm os fluxos de cadastros e interessados. Ambos os typechecks passaram na fase 02. A área Treinamento mantém modalidade e faixa na URL entre as três páginas. Acesso à avaliação coletiva pela turma, condicionado às permissões do currículo. Os resultados de integração e navegador estão na fase 10.

## Fase 04 · Presenças

Aulas do dia mostra horários semanais ainda sem chamada e sessões já materializadas. Histórico e Frequência reusam a lista, os registros oficiais, créditos de reposição, cortes por vigência e mapa por turma. Conferir as faltas pelo filtro de ocorrências sem reposição. O professor pode corrigir e justificar pelos controles existentes. Não há penalidade, promoção ou conquista gerada pela leitura do QR. A fonte oficial continua sendo a marcação na chamada.

O serviço AttendanceWindows verifica as organizações habilitadas na inicialização e a cada 30 segundos. A seleção de aulas no Portal também atualiza as janelas. Há bloqueio transacional da política e da sessão, revisão da sessão e unicidade da marcação. A rotina observa o fuso da escola, dias adjacentes, horário contratado, turma, aluno e matrícula ativos, vigência, histórico e exceções da ocorrência semanal. Marca apenas alunos elegíveis ainda sem registro. Registra a origem automática ou Portal no histórico. No fechamento automático, o ator de referência é o responsável pela configuração.

A rotina recupera janelas abertas antes de uma interrupção. Se o servidor ficar fora durante uma janela inteira, a operação fica para conferência manual. Não cria faltas retroativas de sessões que nunca abriram. Mudanças de política após o início demandam revisão manual. O QR é um endereço fixo, não uma credencial nem prova da localização do aluno. Não há coleta de localização ou biometria.

## Fases 05 e 06 · Eventos, financeiro e Loja

Em Eventos, filtre período e dia ou entre nos exames. Em Recebimentos, procure o participante e confira a instituição e o recebimento individual. A tela de emissão saiu do painel e a rota de emissão recusa a operação. Uma aprovação não cria um certificado. Os documentos anteriores e seus vínculos permanecem armazenados.

O financeiro reaproveita pagamentos, cobranças e estornos. A consulta compartilhada de recebimentos considera pagamentos de cobranças e, para quem também pode ler vendas, vendas pagas com método registrado sem cobrança. Exclui a segunda via de contabilização nas compras de alunos. Relatório de recebimentos desconta pagamentos estornados e o caixa separa entrada original e estorno por data. A mudança de escopo pode alterar totais exibidos em períodos anteriores com vendas diretas registradas, sem modificar os lançamentos.

O catálogo dá acesso a estoque e categorias. A reserva continua no fluxo existente. O pagamento externo confirmado efetiva a venda e a baixa. A retirada atualiza o pedido pago, sem nova venda. Enquanto aguarda retirada, a reversão usa o fluxo de estorno autorizado da venda. A rota legada de conclusão mantém a operação conjunta quando o cliente não solicita retirada posterior. Nenhum pagamento é processado pelo sistema.

## Fases 07 a 09 · Comunicação, configuração e acabamento

Avisos e notificações do Portal preservam o público e preferências. Novos eventos usam o conjunto de eventos elegíveis, vínculo acadêmico e chave única por evento e aluno. O mecanismo interno sincroniza avisos na consulta do Portal. Permanecem as regras existentes para mudanças de aula e participação em exames. A divulgação automotiva saiu das telas escolares. A página inicial continua identificando a mídia associada para não reinseri-la entre vídeos de destaque. Originais e vídeos verticais permanecem inalterados.

O início reúne pendências autorizadas, agenda, chamadas e financeiro. Indicadores detalhados ficam recolhidos. Configurações usa destinos reais e há atalhos de retorno à ficha e à turma. Menu e abas derivam das mesmas permissões. Usuários da plataforma continuam no menu da conta quando autorizado. O painel conserva as tabelas nas listagens e os diálogos de operação. A skill Huashu Design não estava disponível. Foram usados os padrões documentados no repositório.

## Contratos, persistência e reversibilidade

O prefixo administrativo é `/admin/martial-arts/{organizationId}`. Todos os endpoints administrativos exigem sessão da organização e autorização. Mutações exigem CSRF. Nenhuma concessão automática a papéis existentes.

|Migration aditiva|Serviço e contrato|Controle|
|---|---|---|
|083_attendance_windows|AttendanceWindows, GET e PUT `/attendance-policy`, estados em `/sessions`|attendance.manage e também classes.manage para gravar. Política versionada e trilha de configuração. Inativa por padrão.|
|084_certificate_receipts|SchoolCertificates, GET e POST `/certificates/receipts`|certificates.read e gestão para escrita. Exames exigem exams.read e a faixa exige graduation.read. Revisões por participação.|
|085_event_notices|PortalAnnouncements, opção eventNoticesEnabled nos ajustes existentes|Desativada por padrão. Vinculada a eventos publicados e ainda vigentes.|
|086_store_order_pickups|StoreSales, POST `/store/orders/{id}/complete` com awaitPickup e POST `/store/orders/{id}/pickup` com revisão|Pagamento exige gestão de pedidos, vendas e registro de pagamentos. Retirada exige gestão de pedidos. Um comprovante interno de retirada por pedido.|

O Portal usa GET `/portal/dependents/{studentId}/check-in` e POST no mesmo caminho com `/confirm` e sessionId. O proxy público usa o prefixo `/api/portal`. A API exige vínculo vigente do próprio aluno. O QR não concede acesso de responsável nem autoriza ações em outro perfil. Respostas privadas sem cache. Filtros de alunos, matrículas, compras e ações contextuais continuam sob autorização do servidor.

As quatro migrations foram aplicadas e verificadas apenas em `martial_arts_test`. Não foi feita comparação de dados pessoais operacionais. O banco de desenvolvimento não recebeu escrita de migração ou fixtures. Para implantação futura, conferir o ledger, backup e compatibilidade da versão. Aplicar as migrations antes de habilitar as operações. Caso seja preciso interromper, desativar a chamada e avisos de evento, conferir manualmente janelas abertas e concluir ou estornar retiradas pendentes antes de voltar à interface anterior. Preservar tabelas, registros, originais e revisões. Não fazer rollback destrutivo.

## Fase 10 · Verificações locais

- Unidades U. API com 24 aprovações e Admin com 15 em `pnpm test:unit`. Mais 3 testes do novo `test-school-areas.mjs` executados diretamente no Node do container. Cobrem os doze destinos, papéis parciais e grupos e atalhos Automotive. Em instalações que já montam o novo script em scripts/, o glob do Admin o inclui automaticamente, sem somar de novo.
- Integração PostgreSQL. Oito scripts passaram contra bancos isolados. Em `apps/api/scripts/test-school-*.mjs`, attendance (F), inquiries (I), progression (E), media (M), store (L), finance-concurrency (P) e dashboard. Em `packages/database/scripts/test-school-windows.mjs` (J), janelas simultâneas, ausência de matrícula elegível, escopo, concorrência, sessão cancelada ou movida, fechamento, repetição com outra instância do serviço, justificativa, correção, frequência, filtros, conversão concorrente, recebimento de certificado e revisões. A simulação de reinício recriou o serviço com o banco preservado, sem derrubar o servidor local.
- Chromium com API e PostgreSQL de teste. Cinco execuções distintas em `packages/database/scripts`. `test-school-class-browser.mjs` no modo padrão (T) verificou ficha, turma, navegação por teclado, limites e permissões. Com `SCHOOL_AREAS=1` (N) conferiu as 12 entradas, 34 destinos em 360, 390, 768, 1024, 1440 e 1920 px, erros JS e HTTP administrativos e largura do documento. Com `SCHOOL_CHECKIN=1` (Q) verificou login pelo endereço do QR, perfil alheio, CSRF, confirmação, duplicidade, revogação e aviso único entre eventos elegíveis e restritos. `test-school-management-browser.mjs` (G) percorreu acordos, pagamentos, reposições, graduação, avaliação e acesso negado. `test-school-store-browser.mjs` (V) cobriu catálogo, mídia de produto, pedido, reserva, baixa, retirada, reenvio de chamadas, estorno e permissões.
- Correções durante a validação. Incluídas regras do proxy local, título do editor, preservação do destino de login, campos atuais de acordos e contratos de teste, seletores para graduação e modal de produto, espera do carrinho e proteção contra repetir pagamento e retirada. Foram executados novamente os casos afetados.
- Qualidade. Check e build em API, Admin e martial-arts-web. Astro conferiu 106 arquivos sem erros, avisos ou sugestões no check. O build do painel avisou sobre tamanho de chunks. Não há script de lint independente nesses aplicativos. `git diff --check`, Compose config, health, readiness e OpenAPI verificados. Os cinco novos caminhos constam do OpenAPI. Admin em `http://admin.localhost:5173`, com host validado. Os dois sites responderam HTTP 200. O ClamAV estava unhealthy. A integração de imagens passou, mas não foi homologada a varredura de PDF.
- Limites. Houve inspeção de capturas representativas em ambos os temas. A varredura de largura não testa todos os controles ou diálogos nem todas as combinações de tema. Sem homologação em aparelho físico, leitura por câmera, auditoria completa de acessibilidade, testes integrais de Automotive ou validação manual com usuários reais. Não houve disparos externos, publicação de mídia operacional, deploy ou commit.

## Conferência manual proposta

1. Em ambiente de teste com as quatro migrations, entrar no Admin com uma conta autorizada e selecionar a escola. Conferir os destinos e repetir com um professor de escopo limitado.
2. Abrir Alunos, filtrar turma e modalidade e consultar uma ficha. Conferir frequência, graduação, compras e cobranças. Voltar à turma e acessar a avaliação coletiva.
3. Em Presenças, configurar a janela antes de uma aula futura e abrir o endereço do QR com a conta do aluno. Para outro dispositivo, definir VITE_MARTIAL_ARTS_ORIGIN com a origem acessível e autorizada do Portal antes de gerar o QR. O padrão local é http://localhost:4322. Confirmar, repetir e conferir o histórico após o fechamento.
4. Registrar recebimento em Eventos com autorização e testar uma correção. Conferir os ajustes de Comunicação com um evento elegível e outro restrito.
5. Na Loja, confirmar uma reserva, registrar pagamento externo e conferir a baixa. Confirmar retirada, verificar a venda única e cruzar com Financeiro → Relatórios. Para testar cancelamentos e estornos, usar somente o ambiente isolado.

## Inventário final de arquivos

### Criados

- `apps/admin/scripts` — `test-school-areas.mjs`.
- `apps/admin/src/modules/martial-arts` — `areas.css`, `areas.tsx`, `attendance-policy.tsx`, `context.tsx`, `receipts.tsx`.
- `apps/api/src/modules/martial-arts/attendance` — `windows.ts`.
- `apps/api/src/modules/martial-arts/finance` — `receipts.ts`.
- `docs` — `SHEN_ADMIN.md`.
- `packages/database/migrations/martial-arts` — `083_attendance_windows.sql`, `084_certificate_receipts.sql`, `085_event_notices.sql`, `086_store_order_pickups.sql`.
- `packages/database/scripts` — `test-school-windows.mjs`.

### Modificados

- `.` — `README.md`.
- `apps/admin` — `vite.config.ts`.
- `apps/admin/src/app` — `navigation-groups.ts`, `notifications.tsx`, `shell.tsx`.
- `apps/admin/src/modules/martial-arts` — `academic-assessments.tsx`, `achievements.tsx`, `announcements.tsx`, `attendance.tsx`, `classes.tsx`, `curricula.tsx`, `curriculum-board.tsx`, `dashboard.tsx`, `editorial.tsx`, `enrollments.tsx`, `events.tsx`, `finance.tsx`, `inquiries.tsx`, `navigation.ts`, `portal-access.tsx`, `progression.tsx`, `routes.tsx`, `settings.tsx`, `store-orders.tsx`, `store-overview.tsx`, `store-products.tsx`, `store-sales.tsx`, `students.tsx`, `training-library.tsx`, `training-routines.tsx`.
- `apps/api/scripts` — `test-school-attendance.mjs`, `test-school-dashboard.mjs`, `test-school-inquiries.mjs`, `test-school-store.mjs`.
- `apps/api/src` — `app.module.ts`.
- `apps/api/src/modules/martial-arts` — `management-openapi.ts`.
- `apps/api/src/modules/martial-arts/attendance` — `controller.ts`, `service.ts`.
- `apps/api/src/modules/martial-arts/certificates` — `contracts.ts`, `controller.ts`, `service.ts`.
- `apps/api/src/modules/martial-arts/classes` — `service.ts`.
- `apps/api/src/modules/martial-arts/dashboard` — `controller.ts`, `service.ts`.
- `apps/api/src/modules/martial-arts/enrollments` — `controller.ts`, `service.ts`.
- `apps/api/src/modules/martial-arts/events` — `service.ts`.
- `apps/api/src/modules/martial-arts/finance` — `controller.ts`, `service.ts`.
- `apps/api/src/modules/martial-arts/inquiries` — `service.ts`.
- `apps/api/src/modules/martial-arts/portal` — `announcements.service.ts`, `auth.service.ts`, `controller.ts`.
- `apps/api/src/modules/martial-arts/store` — `openapi.ts`, `order-controller.ts`, `order-reservations.ts`, `sales-controller.ts`, `sales.ts`.
- `apps/api/src/modules/martial-arts/students` — `contracts.ts`, `controller.ts`, `service.ts`.
- `apps/martial-arts-web/src/components` — `PortalApp.tsx`.
- `apps/martial-arts-web/src/lib` — `portal-proxy.ts`.
- `apps/martial-arts-web/src/pages` — `index.astro`.
- `apps/martial-arts-web/src/pages/portal` — `index.astro`.
- `docs` — `PROJECT_STATUS.md`.
- `docs/requirements` — `MARTIAL_ARTS_COMMUNICATION.md`, `MARTIAL_ARTS_FINANCE.md`, `MARTIAL_ARTS_MANAGEMENT.md`, `MARTIAL_ARTS_PORTAL.md`, `MARTIAL_ARTS_STORE.md`.
- `packages/database/scripts` — `test-school-class-browser.mjs`, `test-school-management-browser.mjs`, `test-school-store-browser.mjs`.

As 48 capturas de teste estão agrupadas em [screenshots/shen-admin](screenshots/shen-admin/). Os artefatos de build, logs e dependências locais ficam fora do inventário.
