# Portal do aluno · jornada marcial

**Resultado local** — As cinco telas principais, a navegação e a organização da conta foram redesenhadas. A implementação visual e a validação focada estão concluídas. A conferência da escola e a homologação em aparelhos físicos permanecem pendentes. A entrega não certifica todas as operações históricas dos módulos complementares. Não houve publicação.

**Leitura rápida** — [Comparação antes e depois](#capturas-reais) · [Testes e limitações](#arquivos-e-verificações) · [Reprodução](#como-reproduzir).

## Fase 00 · inventário antes do redesign

A página Astro usa Base em modo privado, PortalApp em React e o roteador portal-navigation. O proxy de mesma origem /api/portal encaminha os caminhos permitidos ao backend. As consultas dependem de auth/me e dependents. A mutação conserva sessão, verificação de origem, vínculo e CSRF. A troca cancela a requisição anterior e remonta a tela com chave nova. A origem do QR e a automação pertencem à gestão escolar.

Na matriz, A representa /portal/alunos/{id}/ e D representa dependents/{id}/ na API. As demais URLs do navegador são relativas a /portal/. A última coluna identifica o teste previsto na auditoria. A matriz de homologação abaixo delimita o que foi exercitado e o que continua sem evidência operacional.

|Origem|Componente|API existente|Permissão ou limite|Destino implementado|Teste|
|---|---|---|---|---|---|
|login, ativar, recuperar-acesso|PortalPage|auth, convite e recuperação|Fluxos de visitante e tokens de uso restrito|Mesmas páginas|Entrada e sessão|
|Topo, Mais, menu lateral|PortalShell|auth/me, dependents, auth/logout|Aluno selecionado e permissões por vínculo|Cinco áreas, Mais, conta e seletor|Rotas, teclado e saída|
|Início|PortalHome, JourneyOverview, FamilySummary|D academic, schedule, achievements, events, financial, notifications|Cada escopo é independente|Saudação, próxima aula, presença, modalidades e resumo familiar|Múltiplas matrículas e perfis|
|?presenca=1|CheckIn|D check-in e confirm|Somente aluno elegível, validação no servidor|Atalho e mesmo endereço|QR, recusa e duplicidade|
|Início, apresentação e estudos|StudyStart, Experience, Referral|training-library, study, experience, referrals|Acesso acadêmico e opções autorizadas|Início e recursos originais|Atalhos|
|A frequencia|AttendancePage|D attendance e academic|Acesso acadêmico. Histórico limitado pela API a 300 registros já realizados|Frequência, calendário de registros, filtro, lista|Troca de mês e modalidade|
|A progresso|ProgressionPage, AssessmentHistory|D progression|Acadêmico, critérios compartilhados. Vínculo oficial por ID da sequência|Evolução, jornada e histórico|Oficial e legado|
|A progresso?aba=curriculo|Curriculum|curricula/{id} e itens|Vínculos e elegibilidade originais|Aba Currículo|Abertura e estado vazio|
|A biblioteca|LibraryPage, TrainingShelf|training-library, assets, progress, study, training-routines e sessions|Publicação e elegibilidade originais|Treinamento, rotinas e documentos|Abertura|
|A horarios|SchedulePage, ClassCalendar|D schedule, academic, events|Horários contratados|Agenda em Mais e no início|Calendário|
|A conquistas|AchievementsPage, YearReview|D achievements e academic|Somente evidências registradas|Conquistas em Mais|Abertura|
|A eventos|SchoolEventsPage|D events e registrations|Elegibilidade, inscrição e situação originais|Eventos em Mais e no início|Abertura|
|A certificados|SchoolCertificatesPortalPage|D certificates, pdf|Histórico autorizado, sem emissão|Certificados em Mais e na jornada|Abertura|
|A carteirinha|StudentPass|D card, foto autorizada|Acesso acadêmico|Carteirinha em Mais e no início|Abertura|
|financeiro|FinancialDashboard|financial|Alunos com acesso financeiro, valores em centavos|Financeiro, plano, cobranças e detalhes|Vencimentos, pagamento e acesso|
|Compras e Loja|FinancialDashboard, PortalHome|financial, auth/me|Compras vinculadas e loja habilitada|Financeiro e catálogo público existente|Atalhos|
|notifications|NotificationCenter, NotificationBell|notifications, ?unread=true, read/{id}, read-all|Destinatários autorizados por vínculo|Avisos, filtro e leitura|Leitura e links|
|perfil|PortalPage, PortalPushPreferences|auth/me, auth/password/change e push|Conta da sessão, sem alteração de consentimento|Minha conta|Abertura|
|A perfil individual|AcademicDashboard, ContractRequests|D profile, academic, contract e requests|Pessoal, acadêmico e contratual separados|Perfil do aluno e acessos familiares|Perfil e troca|

O retorno de attendance exclui aulas futuras e canceladas e não inclui dias sem chamada. O resumo fornece percentual mensal e contadores acumulados. A lista de progressão inclui a sequência oficial e o ID do nível vigente. Recebimento textual administrativo, emissora e histórico detalhado de todos os exames não estão no contrato do Portal. A interface não deduz esses dados. Preservar acesso a certificados anteriores, sem solicitar endpoints administrativos.

## Decisões de implementação

- **01 e 02**. PortalShell conserva os links Astro e a navegação React. O menu lateral persiste acima de 760 px, com conteúdo limitado a 1190 px. Na tela menor, os cinco acessos principais se distribuem pela largura conforme a autorização. Mais e a conta ficam no topo. O menu fecha com Escape e devolve o foco. A troca de aluno apresenta uma superfície de carregamento e cancela a consulta anterior. Os dados continuam em memória e a sessão permanece sob controle da API.
- **03**. PortalHome usa a arte institucional já existente em images/tradicao.webp, o primeiro nome do perfil selecionado, a próxima aula, o atalho do QR, os avisos do destinatário e um acesso direto por matrícula. O vínculo da graduação na resposta acadêmica do início não basta para conferir a sequência oficial. Por isso, a capa mostra o nome da graduação e a representação de faixa fica em Evolução. Dados pessoais, conquistas, orientações de entrada, atalhos e acessos familiares continuam disponíveis.
- **04**. MonthRing, MonthSummary e Metric apresentam os contadores e o percentual mensal da resposta acadêmica. O mês do histórico filtra somente registros. O calendário começa no mês mais recente com chamada e usa os dias da escola. Quando há mais de uma situação num dia, a lista discrimina as aulas. A lista começa com 12 itens e aceita expansão até a última chamada recebida. A navegação guarda período e modalidade na URL e a quantidade exibida no histórico do navegador.
- **05**. A identificação da graduação usa o ID da sequência da própria modalidade. Registros sem vínculo recebem tratamento neutro. A ordem, os prazos, os dados do currículo e os resultados vêm das consultas existentes. Um nível anterior na sequência, por si só, não comprova conquista. Os registros vinculados preservam data, mudança de graduação e acesso ao certificado histórico.
- **06**. FinancialDashboard mantém a aritmética original em centavos, com valores gerados pela API. O resumo separa vencidos e a vencer dentro do valor em aberto. O próximo vencimento usa a cobrança mais próxima dessa segunda lista. Cancelamentos ficam identificados no histórico e fora dos totais. Os detalhes preservam período, descontos, justificativas, pagamento parcial, saldo e estorno. O filtro familiar continua disponível para mais de uma pessoa autorizada.
- **07**. NotificationCenter agrupa por data de exibição e identifica categoria, horário e estado em texto. O nome da pessoa aparece para contas com vários vínculos. O título leva à informação vinculada com o perfil do destinatário. As ações de leitura mantêm os mesmos endpoints e atualizam a contagem do sino.
- **08 a 10**. Minha conta reorganiza identificação, notificações do aparelho e senha. Treinamento, agenda, eventos, conquistas, certificados, carteirinha e loja conservam seus componentes e seus fluxos. A navegação respeita áreas seguras e a preferência por movimento reduzido. A identidade usa Jakarta, carvão, superfícies quentes e os temas do portal. Huashu Design não estava disponível. Não houve novas dependências, mídia, endpoints, migrations, contratos ou modificações de backend, painel, site público ou Automotive nesta entrega.

## Fase 11 · homologação local

As evidências usam Chromium, React, Astro, a API real em processo de teste e organizações sintéticas nos bancos isolados `platform_core_test` e `martial_arts_test`. Os dados e níveis visíveis nas capturas não representam alunos, indicadores ou currículos oficiais. A criação de cenários não toca a base operacional.

|Fluxo preservado|Evidência de execução|Limite|
|---|---|---|
|Login, saída, autorização|Entrada de aluno, saída pela conta e entrada de responsável. A API rejeitou a consulta acadêmica de ID sem vínculo.|Ativação, redefinição e mudança de senha não exercitadas.|
|Troca de perfil|Responsável com dois dependentes. Troca pela seleção de frequência, retorno ao início com o dependente correto, abertura dos dois acessos, sem financeiro ou check-in de aluno no menu.|Escopos financeiros mistos e alterações de autorização no meio de uma tela aberta requerem validação adicional.|
|Início, atalhos e navegação|Duas matrículas, novo aluno sem matrícula e uma matrícula. Mais abriu por Enter, Escape devolveu o foco. Navegação interna sem novo documento. Os botões visíveis da barra inferior mediram pelo menos 44 × 44 px.|A apresentação inicial e os acessos de comunidade permanecem. Não houve envio de sugestões, dúvidas ou convites.|
|Presença|Cenário sem aula pelo atalho, QR com login, autorização, CSRF, confirmação, recusa de repetição, revogação e uma única gravação pela suíte de chamada.|Sem câmera ou leitura de QR em aparelho físico.|
|Frequência|Alternância de modalidade e mês, Voltar mantendo o filtro, 101 registros alcançáveis, zero com uma falta e ausência de chamadas.|O percentual continua referente ao mês atual. Não há percentual geral pronto nem consulta histórica além do limite da API.|
|Evolução|ID oficial com faixa, nível demonstrativo sem faixa, histórico com modalidade preservada, avaliação compartilhada, exclusão de anotação interna, outro perfil sem avaliações.|Sem emissão de certificado. Detalhes não fornecidos pela API não foram inferidos.|
|Currículo, treinamento, rotinas|Abertura do currículo sem programa publicado, listagem da rotina e abertura de conteúdo privado da modalidade. A biblioteca exigiu a configuração explícita da política na escola sintética.|Sem envio, reprodução de vídeo, alteração de progresso, sessão de treino ou confirmação documental.|
|Agenda, eventos e conquistas|Abertura das rotas, calendário, evento sintético publicado visível, conquistas em estado vazio.|Sem inscrição, cancelamento, concessão ou exportação.|
|Carteirinha e certificados|Rotas carregadas no contexto autenticado, com verificação de erros HTTP e largura.|Sem exercitar PDF, foto ou download de arquivo histórico.|
|Financeiro|Quatro lançamentos. Conferência de saldo em aberto, detalhe de parcial vencido e pagamento quitado. O acesso a compras recebe foco direto.|Sem pagamento, reversão ou edição. Não testados descontos familiares, cobrança cancelada e estorno com dados preenchidos nesta rodada.|
|Loja e pedidos|Link condicionado à loja habilitada, HTTP 200 na loja e acesso à seção de compras pelo endereço direto. Capturas do cenário sem compras.|Sem produto, pedido real, venda, retirada ou mudança de estado.|
|Avisos|Mais de 27 itens. Filtro por teclado, leitura individual, leitura coletiva, contador, vazio, abertura de uma mensagem para a agenda e Voltar.|Sem envio externo. O histórico está limitado ao que a API entrega.|
|Perfil e conta|Abertura do perfil e da conta. Foco na senha oculta a barra no celular. Saída pela conta.|Sem escrita em dados pessoais, contratos ou preferências de push.|

### Capturas reais

As imagens anteriores foram geradas antes da alteração, com o mesmo roteiro básico e dados sintéticos da mesma natureza. A suíte final amplia os cenários e remove da captura a barra de desenvolvimento do Astro. As instâncias usam IDs e horários próprios. Em Evolução, o exemplo atual abre a modalidade com sequência confirmada e há uma captura separada do registro demonstrativo.

|Tela|Antes · computador|Atual · computador|Antes · celular|Atual · celular|
|---|---|---|---|---|
|Início|[1440 px](screenshots/portal-jornada/antes-inicio-1440.png)|[1440 px](screenshots/portal-jornada/inicio-1440.png)|[390 px](screenshots/portal-jornada/antes-inicio-390.png)|[390 px](screenshots/portal-jornada/inicio-390.png)|
|Frequência|[1440 px](screenshots/portal-jornada/antes-frequencia-1440.png)|[1440 px](screenshots/portal-jornada/frequencia-1440.png)|[390 px](screenshots/portal-jornada/antes-frequencia-390.png)|[390 px](screenshots/portal-jornada/frequencia-390.png)|
|Evolução|[1440 px](screenshots/portal-jornada/antes-evolucao-1440.png)|[1440 px](screenshots/portal-jornada/evolucao-1440.png)|[390 px](screenshots/portal-jornada/antes-evolucao-390.png)|[390 px](screenshots/portal-jornada/evolucao-390.png)|
|Financeiro|[1440 px](screenshots/portal-jornada/antes-financeiro-1440.png)|[1440 px](screenshots/portal-jornada/financeiro-1440.png)|[390 px](screenshots/portal-jornada/antes-financeiro-390.png)|[390 px](screenshots/portal-jornada/financeiro-390.png)|
|Avisos|[1440 px](screenshots/portal-jornada/antes-avisos-1440.png)|[1440 px](screenshots/portal-jornada/avisos-1440.png)|[390 px](screenshots/portal-jornada/antes-avisos-390.png)|[390 px](screenshots/portal-jornada/avisos-390.png)|

|Outros cenários|Capturas|
|---|---|
|Navegação|[Menu lateral e conta](screenshots/portal-jornada/navegacao-1440.png) · [Mais](screenshots/portal-jornada/mais-390.png) · [Área da conta](screenshots/portal-jornada/conta-390.png)|
|Recursos complementares|[Agenda no computador](screenshots/portal-jornada/agenda-1440.png) · [Agenda no celular](screenshots/portal-jornada/agenda-390.png) · [Biblioteca e rotina](screenshots/portal-jornada/biblioteca-390.png)|
|Frequência|[Check-in](screenshots/portal-jornada/portal-checkin.png) · [Lista expandida](screenshots/portal-jornada/historico-1440.png) · [Sem registros](screenshots/portal-jornada/sem-chamadas-390.png) · [0% com chamada](screenshots/portal-jornada/zero-1440.png)|
|Evolução|[Graduação sem vínculo oficial](screenshots/portal-jornada/legado-390.png) · [Avaliação e currículo vazio](screenshots/portal-jornada/avaliacao-390.png)|
|Financeiro e avisos|[Atraso, parcial e quitada](screenshots/portal-jornada/pagamento-390.png) · [Nenhum aviso não lido](screenshots/portal-jornada/sem-avisos-390.png) · [Avisos não lidos](screenshots/portal-jornada/avisos-390.png)|
|Perfis e temas|[Responsável](screenshots/portal-jornada/responsavel-1440.png) · [Início claro](screenshots/portal-jornada/claro-390.png) · [Frequência clara](screenshots/portal-jornada/claro-1440.png)|
|Telas menores|[320 px](screenshots/portal-jornada/inicio-320.png) · [768 px](screenshots/portal-jornada/inicio-768.png)|

### Arquivos e verificações

|Arquivo|Mudança|
|---|---|
|`apps/martial-arts-web/src/components/PortalApp.tsx`|Adaptação dos componentes e novos indicadores MonthRing, MonthSummary, Metric e AttendanceCalendar. Navegação, contexto, foco e telas principais. O fluxo de presença anterior permanece no arquivo.|
|`apps/martial-arts-web/src/styles/portal-journey.css`|Novo estilo carregado pelo PortalApp com escopo visual do portal autenticado.|
|`apps/martial-arts-web/scripts/test-portal-journey.mjs`|Nova suíte com credenciais aleatórias, conferência dos bancos de destino, login, cenários, medidas de largura e capturas.|
|`apps/martial-arts-web/scripts/test-portal-visual-browser.mjs`|Localizadores do menu Mais, modalidade, biblioteca e financeiro adaptados.|
|`packages/database/scripts/test-martial-portal-browser.mjs`|Apenas o roteiro de interface do portal. Abre acessos e detalhes e confere os novos títulos e indicadores.|
|`packages/database/scripts/test-portal-pwa-browser.mjs`|Confere separação dos dois manifestos e dos respectivos workers, inclusive no retorno ao portal.|
|`docs/PORTAL_JORNADA.md`, `docs/PROJECT_STATUS.md`, `docs/requirements/MARTIAL_ARTS_PORTAL.md` e `docs/screenshots/portal-jornada/`|Relatório, estado do projeto, guia e evidências.|

- **Análise e build**. `pnpm check` e `pnpm build` no container de martial-arts-web passaram. O Astro examinou 106 arquivos, com zero erros, avisos e sugestões de diagnóstico. O Vite mantém avisos de depreciação do plugin React sobre esbuild. Não há script separado de lint, teste unitário ou typecheck nesse frontend. Foi feita checagem de sintaxe Node nos quatro scripts de teste.
- **Testes unitários**. `pnpm test:unit` no workspace da API passou em 24 de 24 testes. São testes de contratos e serviços do projeto, distintos dos testes do novo layout.
- **Integração e navegador**. Três roteiros passaram em Chromium. `test-portal-journey.mjs` cobre as cinco páginas em 320, 360, 390, 430, 768, 1024, 1440 e 1920 px no escuro, com verificação de largura do documento e navegação ativa por breakpoint. No claro cobre as mesmas páginas em 390 e 1440 px. Verifica navegação por teclado, destino dos avisos, perfis, histórico e escopos. O navegador pediu movimento reduzido. `SCHOOL_CHECKIN=1 test-school-class-browser.mjs` cobre a chamada autenticada com API e PostgreSQL. `test-portal-pwa-browser.mjs` cobre manifesto, escopo, ícones, cache público permitido e fallback offline sem financeiro. Os roteiros são processos com asserções, sem contagem de casos individuais.
- **Correções durante a validação**. Ajustados o cabeçalho que excedia a tela estreita, o desenho de faixa indevida no início, a distribuição do menu com menos acessos e o retorno a filtros. A primeira execução PWA revelou falta de Lucide no container de navegador. O teste foi repetido com a dependência local e verificando HTTP 200, após substituir a expectativa antiga de que o site institucional não tinha manifesto. A política da biblioteca foi configurada somente na escola de teste para o cenário preenchido.
- **Smoke local**. `bash infra/scripts/compose-local.sh config -q` e `git diff --check` passaram. API pronta, página de login, home da escola, Admin pelo host admin.localhost e home Automotive responderam HTTP 200. A entrada privada sem sessão redirecionou com 302. Smoke de disponibilidade não equivale a regressão completa dos dois produtos.
- **Limitações**. Não executados integralmente os roteiros históricos `test-martial-portal-browser.mjs`, que também exercita gestão, uploads e emissão, e `test-portal-visual-browser.mjs`, que usa credenciais locais DEMO. Seus localizadores atualizados foram checados por sintaxe, com as interações correspondentes exercitadas separadamente no roteiro isolado. Nenhuma operação com contas reais. Não há laudo WCAG, teste de leitor de tela, dispositivo físico, Safari ou teclado virtual nativo. A inspeção das capturas e os testes de foco não substituem homologação visual humana.

### Como reproduzir

Com a stack local e os bancos de teste já preparados, execute a partir da raiz. O serviço de navegador deve usar somente o cluster de teste. O comando abaixo cria novos registros sintéticos com identificadores próprios, sem limpar tabelas. Ele usa uma pasta de saída separada para preservar as capturas da entrega. Na imagem de testes usada nesta rodada, o pacote Lucide precisava ser montado a partir da dependência local do frontend.

```bash
compose="bash infra/scripts/compose-local.sh"
$compose exec -T -w /workspace/apps/martial-arts-web martial-arts-web pnpm check
$compose exec -T -w /workspace/apps/martial-arts-web martial-arts-web pnpm build
$compose exec -T -w /workspace/apps/api api pnpm test:unit
out=$(mktemp -d "$PWD/node_modules/portal-qa.XXXXXX")
mkdir -p "$out/shots"
docker cp -L "$($compose ps -q martial-arts-web):/workspace/apps/martial-arts-web/node_modules/@lucide/astro" "$out/lucide"
$compose run --rm -T --no-deps \
  -v "$PWD/apps/martial-arts-web/src:/workspace/apps/martial-arts-web/src:ro" \
  -v "$PWD/apps/martial-arts-web/public:/workspace/apps/martial-arts-web/public:ro" \
  -v "$PWD/apps/martial-arts-web/scripts:/workspace/apps/martial-arts-web/scripts:ro" \
  -v "$PWD/apps/api/src:/workspace/apps/api/src:ro" \
  -v "$out/lucide:/workspace/apps/martial-arts-web/node_modules/@lucide/astro:ro" \
  -v "$out/shots:/qa" -e NODE_ENV=test --entrypoint node portal-browser \
  apps/martial-arts-web/scripts/test-portal-journey.mjs
```

Para a revisão manual, abra [o portal local](http://localhost:4322/portal/) com uma conta de teste autorizada. Confira a próxima aula, toque em cada matrícula, compare as abas e alterne o tema. Em Frequência, escolha um mês, abra outra página e use Voltar. Abra os detalhes de uma cobrança, depois consulte os avisos e o menu Mais. Em uma conta de responsável, alterne o perfil e confira os atalhos e os dados de cada vínculo. Use um ambiente isolado para qualquer confirmação de presença ou alteração de leitura.
