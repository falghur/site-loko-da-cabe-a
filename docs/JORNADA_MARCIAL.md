# Jornada marcial integrada

## Relatório de entrega · 23 de dezembro de 2026

**Veredito técnico local — aprovado no cenário isolado.** As dez funcionalidades aprovadas foram integradas ao Portal e ao Admin. As fases 00 a 09 cobriram auditoria, implementação, integração visual, proteção de acesso e validação. O histórico é projetado a partir dos registros da escola, sem um novo cadastro de jornada. Não há classificação técnica adicional, checklist individual, promoção ou inscrição automática. O professor mantém a decisão técnica.

**Resultado dos testes.** 49 testes unitários, oito roteiros PostgreSQL e dois fluxos Chromium aprovados. A [matriz de aceite](#aceite-local) detalha 12 decisões, 137 subcritérios e 20 critérios transversais. As [capturas](#capturas-reais) documentam os ensaios com dados sintéticos. A avaliação visual local seguiu o design system do projeto. A skill Huashu Design não estava disponível.

**Pendências.** A migration 087 foi validada exclusivamente no cluster de teste. A escola ainda precisa homologar a experiência e decidir os critérios de cada faixa, em especial como tratar afastamentos. Não se presume decisão para as modalidades. A ativação e a aplicação da migration fora do teste requerem autorização. Sem a migration, as escritas novas e a reconciliação de avisos periódicos não estão disponíveis. Não houve commit, publicação ou deploy.

| Fase | Integração entregue | Verificação |
|---|---|---|
|00|Inventário e fontes abaixo|Baseline e ledger|
|01|Jornadas por modalidade e união de períodos de matrícula|U E|
|02|Requisitos versionados, consumo dos prazos e frequência da Central|U E I|
|03|Monitor, sinalização por contagem no Início e feedback com histórico|E Q|
|04|Linha do tempo e orientação vinculadas à modalidade|U E V|
|05|Meses encerrados e comparação pessoal|U E|
|06|Anos anteriores, capítulos e prévia de PNG local|U E V|
|07|Ficha, Configurações, acesso por Exames e Minha evolução|A E G V|
|08|Escopos, reexecução e reinício|E I Q|
|09|Regressão, builds e aceite documentado|S D e matriz|


## Fase 00 · auditoria anterior à implementação

A base passou em 24 testes unitários da API, 15 do Admin e no roteiro Chromium test-portal-journey.mjs. O ledger consultado foi exclusivamente martial_arts_test até 086. Não ativar migrações no ambiente operacional.

| Decisão | Fonte e implementação encontrada | Mudança planejada e dependência | Teste |
|---|---|---|---|
|01|progression_current, events, cadastro por disciplina, histórico do portal limitado a 300|projetar por aluno e modalidade na API, integrar aos seletores existentes|duas faixas e troca|
|02|progression_levels já tem meses, presenças e critérios, sequência oficial protegida|reutilizar prazos e acrescentar versões de critérios complementares por faixa na configuração|concorrência e histórico|
|03|avaliação curricular existente|rejeitada nova classificação|regressão|
|04|academic-assessments requer instrumento avaliativo|registro opcional sem nota com autoria e contexto junto à ficha, separado da evidência técnica|visibilidade e escopo|
|05|attendance/credit-query, tempo civil de beltTenure|usar as mesmas obrigações por faixa, sem interferir em promoções|correção e reposição|
|06|CurricularAssessments.prepare e Board usam janela inicial de 30 dias|integrar indicadores, filtros e ficha, exigir proximidade configurada|três situações|
|07|graduações, exam_participants, school_event_registrations, student_achievement_awards|projeção cronológica sem duplicar cadastros|participação efetiva e revogação|
|08|Curriculum já filtra acesso aos materiais|orientar conforme dados visíveis e requisitos|mudança de critério|
|09|inbox e resumo corrente|agregar meses encerrados pelo fuso da escola na leitura e avisar internamente|virada, retomada|
|10|enrollments e enrollment_status_history|unir intervalos, diferenciar lacunas, preservar histórico|pausa e retorno|
|11|Conquistas já tem contagem anual simples e exportação adulta|agregar créditos da central e fatos datados, capítulos e imagem local opcional|dois anos e privacidade|
|12|fluxo oficial de exames|adiado checklist individual|regressão|

Somente 02 e 04 exigem armazenamento adicional. Riscos principais são contar duas vezes um horário, extrapolar permissão de turma, confundir legado com graduação oficial e atribuir fatos sem modalidade a uma disciplina. Não há regra implícita para descontar afastamentos. A data de ingresso representa o primeiro vínculo registrado, não prática anterior em outra escola.

## Operação e fontes

- Em **Configurações → Modalidades → Faixas e graduações**, selecione a modalidade e abra **Requisitos** do nível. Prazo em meses continua no controle de prazo oficial. O número de aulas complementa ou substitui o mínimo orientativo daquela faixa na projeção. Um campo vazio preserva o mínimo cadastrado no nível. Frequência é um percentual inteiro de 1 a 100. A janela opcional de proximidade usa dias restantes do prazo, nunca uma estimativa de aprovação.
- Alterações de requisitos são prospectivas para o acompanhamento em curso. Aplicam-se às próximas leituras, inclusive às presenças já lançadas na graduação atual. Nenhuma alteração regrava resultados, concessões ou avaliações oficiais. Versões de requisitos são inserções com autor e revisão crescente. Uma revisão concorrente obsoleta retorna conflito.
- Em **Alunos → Ficha → Jornada marcial e feedback**, escolha a modalidade. Basta uma observação. O registro é interno até o professor escolher compartilhar o texto integral com o aluno e os responsáveis acadêmicos. Data escolar, autor, evento de graduação e frequência disponível vêm do servidor. Uma observação não gera evidência de domínio, aprovação ou conquista.
- Em **Eventos → Exames → Preparação para exames**, filtre por turma, modalidade, faixa e situação. O nome leva à ficha quando autorizado. A permissão de liberar para exame é independente. Os avisos na seção de pendências do Início são contagens atuais por aluno e modalidade, sem gravar múltiplos avisos ou usar a data da consulta como data de conquista.
- Em **Minha evolução**, a seleção da modalidade controla progresso, orientações, feedback, linha do tempo, resumos e acesso ao currículo. O sinal de estudo usa somente itens disponíveis devolvidos pela API curricular. Os registros sem modalidade ficam separados. A visão geral anual agrega créditos individuais e preserva a modalidade dos acontecimentos.
- Em **Retrospectiva**, escolha ano e visão. Use Anterior e Próximo. Volte pelo último capítulo ou selecione outra seção. A prévia é local. O download de PNG 1080 × 1920 depende de ação adicional. A arte contém o símbolo local, ano, modalidade ou visão geral e totais verificados, sem texto livre de avaliações, nome ou identificador. A condição de maioridade segue a restrição de exportação existente. Na ausência de comprovação, inclusive para menores acompanhados pelo responsável, só há consulta. Não há armazenamento ou entrega externa.
- As datas usam o dia civil da configuração escolar. O primeiro ingresso é o início de matrícula mais antigo conhecido por modalidade. Dias de matrícula incluem início e último dia ativo. Os intervalos contíguos ou sobrepostos são unidos. Tempo decorrido na graduação conta diferenças de datas, com meses de calendário calculados pelo PostgreSQL. Interrupções podem contar ou ser descontadas mediante regra explícita. Sem política e com lacuna relevante o indicador fica indisponível. O monitor nunca transforma proximidade em autorização.
- A fonte de frequência é a obrigação de aula da Central, inclusive a data original das reposições. Atraso conta como presença. Justificativa, aulas canceladas, futuras e sem chamada válida ficam fora. Sem denominador o percentual é nulo. Uma matrícula encerrada sem trilha de estados pode ter chamadas que a Central não consegue considerar elegíveis. A apresentação sinaliza dados incompletos e não cria estados históricos para compensar. Não há duração efetiva confiável das aulas, portanto não se publicam horas.
- Resumos e capítulos são projeções sob demanda, sem cron ou snapshots acadêmicos paralelos. A primeira consulta após a virada mostra períodos encerrados com registros. A [correção de recuperação](AUTOMACAO_JORNADA.md) usa a referência persistente da migration 088 por organização, conta, aluno e vínculo. Na estreia, a caixa seleciona o último mês elegível por modalidade e o último ano elegível do aluno. Nas consultas seguintes recupera lacunas desde a referência, inclusive em séries sem aviso anterior. Sem consulta não há execução em segundo plano. Uma chave por destinatário, aluno e período, incluindo a modalidade no mês, impede duplicidade. O prefixo acadêmico já é excluído do worker de push. Uma correção histórica altera o relatório na próxima leitura. Um PNG que o usuário já baixou permanece como estava.

## Fontes técnicas e permissões

Os caminhos abaixo são relativos a `apps/api/src/modules/martial-arts`. As rotas administrativas usam o prefixo `/admin/martial-arts/{organizationId}`.

| Código | Endpoint e arquivos | Dados e proteção |
|---|---|---|
|P|GET `/portal/dependents/{studentId}/progression`, `portal/auth.service.ts`, `progression/journey-data.ts`, `progression/journey.ts`|Sessão individual, vínculo vigente, acesso acadêmico, feedback compartilhado. Histórico de progressão sem corte de 300 registros.|
|F|GET/POST `students/{id}/journey`, `progression/controller.ts` e `journey-management.ts`|Leitura de aluno, gestão de graduação e escopo docente global ou turma atribuída. Leitura administrativa dos fatos de eventos e exames condicionada às respectivas permissões.|
|R|GET/POST `levels/{level}/requirements`, mesmos arquivos|Gestão de graduação da organização, validação Zod, nível ativo na escrita e proteção por revisão.|
|M|GET `curricula/assessment/preparation` e `curricula/assessment/attention`, `academic-assessments/curricular.ts`|Gestão de graduação, leitura de exames, escopo de treinamento. Não altera clearance ou inscrição.|
|C|GET `/portal/curricula/{studentId}`, `attendance/credit-query.ts` e `achievements/service.ts`|Material continua sob políticas da biblioteca. A contagem anual preexistente também usa créditos da Central.|
|N|GET `/portal/notifications`, `portal/announcements.service.ts`|Revalidação do destinatário, conflito ignorado somente em chaves já existentes.|
|I|Migração `packages/database/migrations/martial-arts/087_martial_journey.sql`|Somente duas tabelas novas, `journey_rules` e `journey_feedback`, com FKs organizacionais e SELECT/INSERT para runtime. Sem backfill. Em reversão usar a aplicação anterior mantendo as tabelas e os dados. Nenhuma permissão de conta concedida.|

**Arquivos de interface e integração.** O Admin usa `apps/admin/src/modules/martial-arts/{journey.tsx,progression.tsx,students.tsx,curricula.tsx,curriculum-board.tsx,areas.css}`, `apps/admin/src/app/notifications.tsx` e a lista explícita de rotas em `apps/admin/vite.config.ts`. No Portal foram alterados `apps/martial-arts-web/src/components/{PortalApp.tsx,Curriculum.tsx}` e criados `MartialJourney.tsx` e `martial-journey.css`. A especificação está em `management-openapi.ts`. Os arquivos novos da API são os três `progression/journey*.ts`. Não há dependências novas.


## Validação local e evidências

| Código | Verificação executada | Resultado |
|---|---|---|
|U|`pnpm test:unit` em apps/api, incluindo `scripts/test-martial-journey.mjs`|31/31. Sete novos casos de projeção, contratos, intervalos, transição civil e correções.|
|A|`pnpm test:unit` em apps/admin|18/18 com os scripts do workspace montados. A imagem local antiga executava só 15. Os três adicionais verificaram as 12 entradas, o perfil limitado e os links do Automotive.|
|Q|`node --import tsx scripts/test-school-<nome>.mjs` em apps/api no db-test|8 roteiros PostgreSQL passaram ao final. progression, attendance, enrollments, assessments, finance, finance-concurrency, dashboard e store.|
|I|`node packages/database/scripts/migrate.mjs martial-arts` no db-test, repetição e `--status`|087 aplicada somente em martial_arts_test. Comparação das 86 linhas anteriores do ledger sem diferença. Sem alteração do histórico já aplicado.|
|E|Chromium, Admin, API e Portal, `MARTIAL_FLOW=1` em `apps/martial-arts-web/scripts/test-portal-journey.mjs` e novo `martial-journey-flow.mjs`|Fluxo integrado aprovado. Requisições autenticadas, duas modalidades, três situações de monitor, dois anos, dois dependentes, 201/409 em concorrência, reinício do processo da API, alterações históricas, perda de permissão, notificações e PNG.|
|G|Mesmo executor com `MARTIAL_FLOW=0`|Regressão aprovada. Início, frequência, evolução, extrato, avisos, leitura, horários, biblioteca, conquistas, eventos, certificados, carteirinha, currículo, conta, tema claro e responsável.|
|V|Inspeção de capturas reais de teste e medição de largura no Chromium|21 imagens. Verificação de largura do documento em 320, 360, 390, 430, 768, 1024, 1440 e 1920 px nas vistas centrais. Redução de movimento ativa. Seleção, prévia e próximos passos com capturas em 390 e 1440. Não houve ensaio físico de toque.|
|S|`pnpm check` e `pnpm build` em api, admin e martial-arts-web, `bash infra/scripts/compose-local.sh config -q`, HTTP local|Seis comandos de workspace aprovados. Compose válido. HTTP 200 em /health, /health/ready, /openapi.json, Portal/login, Admin e duas homes públicas. Especificação inclui requirements, journey e attention.|
|D|Revisão dos arquivos, consultas e caminhos, `git diff --check`|Sem problema de espaços no diff. Não há comando de lint próprio nos três workspaces. Revisão estática é identificada separadamente dos testes executáveis.|

### Ajustes de validação

- O teste de avaliações espera começar sem chave ativa. A primeira execução herdou configuração do ambiente. A repetição isolada com `unset MARTIAL_ARTS_ASSESSMENT_KEYS MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY` somente no processo de teste passou. Nenhuma configuração persistente foi alterada.
- `apps/api/scripts/test-school-finance.mjs` falhou na preparação do plano antigo. Atualizados o vínculo de modalidade sintética e os argumentos de consulta do roteiro para o contrato vigente, preservando as 36 asserções e toda a implementação financeira. O roteiro corrigido e o de concorrência passaram.
- A validação concorrente com builds sofreu uma indisponibilidade temporária. As execuções sequenciais passaram. A imagem local de navegador foi usada com fontes atuais montadas. O build do Portal ainda emite avisos do Vite sobre opções esbuild. O serviço ClamAV já estava indisponível e não integra este fluxo, que não envia arquivos. Não foi executado um novo teste do scanner.
- A consulta mensal e anual foi verificada com dados datados e cortes civis simulados em unidade, inclusive ano bissexto. O reinício foi do processo isolado da API. Não se alterou o relógio do host. O cenário de retorno verificou dados de matrícula com histórico rastreável. Registros legados incompletos continuam sujeitos à elegibilidade da Central.
- Não houve teste de carga, auditoria de toda a base operacional, ensaio de todas as combinações de navegador e tema ou reexecução de toda a suíte comercial Automotive. O ensaio do outro produto cobriu o menu compartilhado e HTTP da página inicial. A aprovação da escola e a ativação operacional permanecem pendentes.

### Repetição controlada

Usar somente infraestrutura de teste local, PostgreSQL de teste ativo e imagens que contenham os fontes, scripts, dependências e pacotes compilados atuais. Os executores conferem o cluster e os nomes dos bancos. O fluxo usa `platform_core_test` e `martial_arts_test`, gera identificadores novos e não precisa limpar registros. Com os demais schemas de teste atualizados, estes são os comandos equivalentes no Compose do projeto. Durante a validação local foram montados os fontes e scripts atuais sobre imagens antigas.

```bash
bash infra/scripts/compose-local.sh run --rm -T --no-deps --entrypoint node db-test packages/database/scripts/migrate.mjs martial-arts --status
bash infra/scripts/compose-local.sh run --rm -T --no-deps --entrypoint node db-test packages/database/scripts/migrate.mjs martial-arts
bash infra/scripts/compose-local.sh run --rm -T --no-deps -e NODE_ENV=test --entrypoint sh db-test -ec 'cd /workspace/apps/api && pnpm test:unit'
bash infra/scripts/compose-local.sh run --rm -T --no-deps -e NODE_ENV=test --entrypoint sh db-test -ec 'cd /workspace/apps/api
for name in progression attendance enrollments finance finance-concurrency dashboard store
do
  node --import tsx scripts/test-school-$name.mjs
done
unset MARTIAL_ARTS_ASSESSMENT_KEYS MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY
node --import tsx scripts/test-school-assessments.mjs'
for flow in 0 1
do
  mkdir -p "node_modules/.reorg/qa-$flow"
  bash infra/scripts/compose-local.sh run --rm -T --no-deps -e NODE_ENV=test -e MARTIAL_FLOW="$flow" -v "$PWD/node_modules/.reorg/qa-$flow:/qa" --entrypoint node portal-browser apps/martial-arts-web/scripts/test-portal-journey.mjs
done
```

## Aceite local

Os códigos de fonte P, F, R, M, C, N e I remetem aos arquivos e endpoints acima. Os demais códigos identificam a verificação. Cada linha é lida em conjunto com o teste integrado de sua funcionalidade. Para 03 e 12, aprovação indica que a exclusão foi respeitada. A numeração dos itens segue a ordem do pedido.

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-01|Jornada independente|APROVADO|P F · E G|Minha evolução e ficha. Duas modalidades e troca de dependente.|
|CA-02|Requisitos configuráveis|APROVADO|R I · U E|Configurações de graduação. Duas faixas e três revisões.|
|CA-04|Feedback opcional|APROVADO|F P · E U|Ficha do aluno. Somente texto compartilhado chega ao Portal.|
|CA-05|Progresso automático|APROVADO|P M C · U E Q|Créditos da Central de Presenças e data real do nível.|
|CA-06|Monitor de exames|APROVADO|M F · E U|Eventos → Exames encaminha ao monitor curricular existente.|
|CA-07|Linha do tempo|APROVADO|P F · E U|Minha evolução e ficha. Fatos datados, com origem.|
|CA-08|Próximos passos|APROVADO|P C · U E|Orientações contextuais junto ao progresso.|
|CA-09|Resumo mensal|APROVADO|P N · E U|Período encerrado na data escolar. Comparação com o registro anterior disponível.|
|CA-10|Continuidade|APROVADO|P F · U E Q|Histórico retido. Uma lacuna de estado pode impedir apuração de tempo efetivo.|
|CA-11|Retrospectiva anual|APROVADO|P N · U E V|Ano civil, visão geral ou por modalidade, capítulos e imagem local sob ação explícita.|
|CA-03|Classificação individual rejeitada|APROVADO|D G Q|Preservada a avaliação curricular preexistente.|
|CA-12|Checklist individual adiado|APROVADO|D E Q|Mantidos exames e liberação explícita.|

### CA-01 · Jornada independente

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-01-01|Jornadas independentes|APROVADO|E|Dois vínculos do mesmo aluno|
|CA-01-02|Separação de faixas, requisitos e exames|APROVADO|E|Promoção na primeira e exame na segunda|
|CA-01-03|Seleção atualiza contexto|APROVADO|E G|Troca no seletor e ausência do feedback anterior|
|CA-01-04|Histórico completo|APROVADO|P G|Consulta sem limite anterior de 300 eventos e acesso pelo histórico|
|CA-01-05|Próxima graduação válida|APROVADO|E|Sucessora oficial na primeira e nula na segunda|
|CA-01-06|Legado preservado|APROVADO|E G|Nível demonstrativo sem faixa oficial|
|CA-01-07|Ausência de dados|APROVADO|U E|Valores nulos, aluno sem chamadas e sequência ausente|
|CA-01-08|Jornadas autorizadas|APROVADO|E|Docente sem atribuição e aluno alheio rejeitados|

### CA-02 · Requisitos configuráveis

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-02-01|Configuração autorizada|APROVADO|E|Salvar no formulário da graduação|
|CA-02-02|Regras distintas por faixa|APROVADO|E|Um mínimo alterado para 999 somente no teste|
|CA-02-03|Independência por modalidade|APROVADO|E|Duas revisões da primeira e uma da segunda|
|CA-02-04|Separação entre objetivo e humano|APROVADO|U E|Aulas, tempo e frequência separados da avaliação final|
|CA-02-05|Sem exigência implícita|APROVADO|U|Estado unset e lista vazia|
|CA-02-06|Indisponibilidade explícita|APROVADO|U E|Sem denominador e sem data|
|CA-02-07|Preservação de graduações|APROVADO|E|Evento atual inalterado após revisão e reinício|
|CA-02-08|Histórico e autoria|APROVADO|E I|Revisões anexadas com ator e instante|
|CA-02-09|Sem critérios institucionais inventados|APROVADO|D R|Valores opcionais e dados de teste isolados|
|CA-02-10|Sem promoção por requisito|APROVADO|E|Três eventos originais após cumprimento e reprocessamento|

### CA-04 · Feedback opcional

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-04-01|Registro pelo professor|APROVADO|E|Dois registros pela ficha|
|CA-04-02|Aluno e modalidade|APROVADO|E|Feedback ausente na segunda modalidade|
|CA-04-03|Contexto automático|APROVADO|E F|Nível, percentual, data escolar e autor no servidor|
|CA-04-04|Sem nota obrigatória|APROVADO|E U|Envio de orientação sem classificação|
|CA-04-05|Sem obrigação em aula|APROVADO|D|Chamada não depende de feedback|
|CA-04-06|Sem periodicidade|APROVADO|E D|Dois registros no mesmo dia|
|CA-04-07|Texto escolhido pelo professor|APROVADO|E|Comparação do texto compartilhado|
|CA-04-08|Sem avaliação gerada|APROVADO|F D|Entrada textual fornecida pelo autor|
|CA-04-09|Histórico de feedback|APROVADO|E|Dois registros administrativos|
|CA-04-10|Visibilidade autorizada|APROVADO|E|Aluno e responsável veem um dos dois|
|CA-04-11|Privacidade|APROVADO|E|Texto interno e ID de autor ausentes na projeção do Portal|
|CA-04-12|Sem concessão automática|APROVADO|E D|Contagens de graduações, participantes e conquistas estáveis|

### CA-05 · Progresso automático

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-05-01|Data real da graduação|APROVADO|E U|Evento corrente e diferença entre datas civis|
|CA-05-02|Somente aulas elegíveis|APROVADO|E Q|Comparação com chamadas esperadas|
|CA-05-03|Separação de presenças|APROVADO|E|Dois períodos anuais com totais próprios da segunda modalidade|
|CA-05-04|Sem dupla contagem|APROVADO|C E|Unicidade por aluno e obrigação original no SQL e soma anual conferida|
|CA-05-05|Correções atualizam indicadores|APROVADO|E|Ausência corrigida para atraso e mudança no monitor|
|CA-05-06|Atraso, justificativa e cancelamento|APROVADO|E Q|Conjunto de quatro situações gera duas chamadas e uma presença|
|CA-05-07|Exclusão de futuras|APROVADO|E|Falta lançada em aula futura fora do indicador|
|CA-05-08|Zero e ausência de informação|APROVADO|U E|0% em fevereiro e nulo sem chamadas|
|CA-05-09|Critérios da graduação|APROVADO|E|Mudança de mínimo altera situação|
|CA-05-10|Mudança de graduação|APROVADO|U Q|Recorte pela nova data e histórico preservado na promoção|
|CA-05-11|Atualização automática|APROVADO|E|Nova consulta reflete correção sem recomputação manual|
|CA-05-12|Idempotência|APROVADO|E U|Leituras idênticas antes e depois do reinício|
|CA-05-13|Avaliação técnica reservada|APROVADO|U D|Critérios de revisão fora do cálculo objetivo|

### CA-06 · Monitor de exames

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-06-01|Acesso a partir de Exames|APROVADO|E|Clique em Preparação para exames sem novo item lateral|
|CA-06-02|Filtros|APROVADO|E|Modalidade, turma, faixa e situação com um resultado|
|CA-06-03|Cumpridos e pendentes|APROVADO|E|Três alunos classificados|
|CA-06-04|Proximidade configurada|APROVADO|U|Janela ausente e limites de quatro e cinco dias|
|CA-06-05|Informação insuficiente|APROVADO|E|Terceiro aluno em unknown|
|CA-06-06|Acesso à ficha|APROVADO|E|Link da lista abre seção expandida|
|CA-06-07|Reação a mudanças|APROVADO|E|Correção de falta e mudança de mínimo|
|CA-06-08|Avisos sem duplicação|APROVADO|M E|Contagem calculada na leitura por aluno e modalidade|
|CA-06-09|Sem aprovação técnica implícita|APROVADO|D E|Ação manual e mensagem de autonomia|
|CA-06-10|Sem inscrição ou promoção|APROVADO|E|Participantes e progressões preservados|

### CA-07 · Linha do tempo

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-07-01|Registros do sistema|APROVADO|E|Eventos sintéticos persistidos no PostgreSQL de teste|
|CA-07-02|Ordenação|APROVADO|E U|Verificação de datas decrescentes nos dois percursos|
|CA-07-03|Origem identificável|APROVADO|P U|Tipo e ID do registro original|
|CA-07-04|Graduações existentes|APROVADO|E|Promoção histórica por data e nome|
|CA-07-05|Exames realizados|APROVADO|E|Apenas resultado efetivo entre dois participantes de exames|
|CA-07-06|Participação confirmada|APROVADO|E|Presente entra e inscrito sem chamada fica fora|
|CA-07-07|Conquistas confirmadas|APROVADO|E D|Apenas concessão não revogada, sem propostas pendentes|
|CA-07-08|Seleção da jornada|APROVADO|E|Troca de modalidade antes de abrir histórico|
|CA-07-09|Marco de frequência|APROVADO|U C|Primeira presença dos créditos deduplicados|
|CA-07-10|Correção refletida|APROVADO|U E|Reavaliação de fatos e totais após correção|
|CA-07-11|Sem duplicação|APROVADO|E|Unicidade por tipo e ID e igualdade em novas leituras|
|CA-07-12|Interrupção|APROVADO|E|Linha idêntica ao encerrar e fatos preservados no retorno|

### CA-08 · Próximos passos

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-08-01|Somente critérios existentes|APROVADO|D E|Dados do monitor e currículo autorizado|
|CA-08-02|Frequência, tempo e estudo|APROVADO|U E|Pendência de prazo, material autorizado e aulas|
|CA-08-03|Sem obrigação artificial|APROVADO|U D|Ausência de regra e orientação neutra|
|CA-08-04|Modalidade correta|APROVADO|E|Troca do percurso selecionado|
|CA-08-05|Acesso à área correspondente|APROVADO|E D|Link parametrizado de frequência e âncora para estudo|
|CA-08-06|Acesso aos materiais|APROVADO|E|Referência indisponível ocultada e despublicação conferida|
|CA-08-07|Atualização da orientação|APROVADO|E|Revisão do mínimo faz aparecer Consultar frequência|
|CA-08-08|Sem aprovação automática|APROVADO|E|Texto direciona ao professor|
|CA-08-09|Informação insuficiente|APROVADO|U D|Estado desconhecido e orientação para consulta|
|CA-08-10|Sem prescrição|APROVADO|D|Mensagens fixas de navegação e informação|
|CA-08-11|Sem checklist|APROVADO|D|Somente indicadores e links|

### CA-09 · Resumo mensal

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-09-01|Mês e fuso|APROVADO|P U E|Data civil do PostgreSQL e corte do mês aberto|
|CA-09-02|Estatísticas separadas|APROVADO|E|Janeiro e fevereiro da segunda modalidade|
|CA-09-03|Total elegível|APROVADO|E|Uma chamada por mês do cenário|
|CA-09-04|Frequência da Central|APROVADO|E C|100% e 0% conforme atraso e falta|
|CA-09-05|Sem chamadas|APROVADO|U|Mês com fato e percentual nulo|
|CA-09-06|Fatos efetivos|APROVADO|E P|Promoção em uma modalidade e exame, evento e conquista na outra|
|CA-09-07|Acumulado separado|APROVADO|V P|Seletor de mês e totais restritos à competência|
|CA-09-08|Comparação individual|APROVADO|V E|Comparação com o registro anterior da mesma trilha|
|CA-09-09|Disponibilidade após encerramento|APROVADO|U P|Sem antecipar mês corrente|
|CA-09-10|Correção histórica|APROVADO|E|Fevereiro de 0% para 100% após correção|
|CA-09-11|Sem duplicar resumos|APROVADO|U E|Um agrupamento por período, inclusive após reinício|
|CA-09-12|Aviso interno único|APROVADO|N E|Leituras concorrentes e chaves de mês distintas|
|CA-09-13|Sem ranking|APROVADO|D|Projeção individual|

### CA-10 · Continuidade

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-10-01|Jornada preservada|APROVADO|E|Leitura após encerramento|
|CA-10-02|Graduação preservada|APROVADO|E|Mesmo ID de evento antes e depois do retorno|
|CA-10-03|História acadêmica|APROVADO|E G Q D|Chamadas, exames e conquistas no retorno. Avaliações por aluno e modalidade preservadas nas consultas|
|CA-10-04|Reutilização|APROVADO|E|Uma trilha com dois intervalos|
|CA-10-05|Interrupções|APROVADO|E U|Lacuna de dois dias no cenário e pausa com histórico|
|CA-10-06|Sobreposição|APROVADO|U|União de vínculos sobrepostos|
|CA-10-07|Tempo total e ativo|APROVADO|E V|Diferença entre dias corridos e ativos|
|CA-10-08|Prazo configurado|APROVADO|U|Inclusão ou exclusão explícita de pausas|
|CA-10-09|Política ausente|APROVADO|U|Indisponível quando há interrupção relevante|
|CA-10-10|Sem rebaixamento|APROVADO|E|Nível e referência de evento mantidos|

### CA-11.A · Integridade anual

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-11.A-01|Ano selecionado|APROVADO|E|Alternância entre dois anos|
|CA-11.A-02|Intervalo correto|APROVADO|E U|Evento datado no ano anterior ao último encerrado|
|CA-11.A-03|Estatísticas reais|APROVADO|E|Duas aulas elegíveis, uma presença em cada ano de teste|
|CA-11.A-04|Detalhamento|APROVADO|E|Duas trilhas, com graduação distinta|
|CA-11.A-05|Consolidação|APROVADO|E C|Soma dos registros das trilhas e promoção única na visão geral|
|CA-11.A-06|Horas de treinamento|APROVADO|D|Omitidas por falta de duração efetiva confiável|
|CA-11.A-07|Mês de maior participação|APROVADO|U E|Janeiro e cenário de empate entre fevereiro e março|
|CA-11.A-08|Graduações e conquistas|APROVADO|E|Data e faixa da promoção, revogação excluída|
|CA-11.A-09|Sem preenchimento fictício|APROVADO|U D|Sem frequência quando não há chamada|
|CA-11.A-10|Anos anteriores|APROVADO|E|Consulta e troca de ano no Chromium|

### CA-11.B · Automação anual

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-11.B-01|Ano encerrado|APROVADO|U|Indisponível em 31 de dezembro, disponível em 1º de janeiro|
|CA-11.B-02|Anos futuros|APROVADO|U E|Datas relativas no navegador e transição simulada 2028–2030|
|CA-11.B-03|Sem duplicar retrospectivas|APROVADO|U E|Agrupamento pela chave do ano|
|CA-11.B-04|Aviso anual único|APROVADO|N E|Chave anual, concorrência e link de destino|
|CA-11.B-05|Recuperação|APROVADO|E|Reinício da API com nova leitura do mesmo ano|
|CA-11.B-06|Correções|APROVADO|E|Alteração histórica refletida na leitura anual|
|CA-11.B-07|Sem reinício acadêmico|APROVADO|U E D|Agregação somente de leitura, mesmo evento de faixa|

### CA-11.C · Experiência da retrospectiva

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-11.C-01|Sequência|APROVADO|E|Anterior, próximo e último capítulo|
|CA-11.C-02|Capítulos condicionais|APROVADO|E D|Grupos e frequências apenas quando disponíveis|
|CA-11.C-03|Sem estatísticas inventadas|APROVADO|U E|Totais compatíveis com a preparação do teste|
|CA-11.C-04|Desktop e celular|APROVADO|E V|Controles em 1440 e 390 px|
|CA-11.C-05|Movimento reduzido|APROVADO|E D|Chromium com reduce e CSS condicionado a no-preference|
|CA-11.C-06|Saída|APROVADO|E|Voltar à jornada retorna ao progresso|

### CA-11.D · Compartilhamento

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-11.D-01|Prévia|APROVADO|E V|Visualização antes do download|
|CA-11.D-02|Identidade da escola|APROVADO|V|Símbolo local na arte vertical|
|CA-11.D-03|Números da arte|APROVADO|V E|Uma presença e 50% no ano da segunda modalidade|
|CA-11.D-04|Ação explícita|APROVADO|E|Download pelo link Baixar imagem PNG|
|CA-11.D-05|Sem publicação automática|APROVADO|D|Canvas e download locais|
|CA-11.D-06|Privacidade dos dados|APROVADO|V D|Sem nome, ID, data pessoal, dinheiro ou texto privado|
|CA-11.D-07|Autorização|APROVADO|E|Adulto autorizado, consulta do menor sem exportação e revogação acadêmica|
|CA-11.D-08|Sem URL pública|APROVADO|D|PNG local sem endpoint de entrega|
|CA-11.D-09|Sem certificado|APROVADO|V|Arte identificada como retrospectiva marcial|

### CA-03 · Classificação individual rejeitada

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-03-01|Sem nova classificação|APROVADO|D|Nenhuma escala ou entidade de classificação técnica|
|CA-03-02|Sem notas obrigatórias|APROVADO|U E|Feedback sem pontuação|
|CA-03-03|Avaliações existentes|APROVADO|G D|Consulta de evolução e manutenção do quadro técnico|

### CA-12 · Checklist individual adiado

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CA-12-01|Sem checklist|APROVADO|D V|Somente orientação e leitura|
|CA-12-02|Sem módulo permanente|APROVADO|D|Menu lateral preservado|
|CA-12-03|Exames existentes|APROVADO|Q E|Fluxo de aprovação e vínculo, participantes preservados|

### Critérios transversais

| ID do critério | Funcionalidade | Status | Teste ou evidência | Observações |
|---|---|---|---|---|
|CT-01|Dados históricos|APROVADO|E I Q|Comparação dos 86 registros do ledger e invariantes acadêmicos nas bases de teste|
|CT-02|Permissões|APROVADO|E|Admin, docente sem atribuição, aluno e responsável|
|CT-03|Isolamento de alunos|APROVADO|E|Acesso alheio negado e troca de dependente|
|CT-04|Isolamento de modalidades|APROVADO|E|Troca e comparação dos dados segregados|
|CT-05|Idempotência|APROVADO|U E|Mesmos dados na releitura e uma gravação por revisão concorrente|
|CT-06|Retomada|APROVADO|E|Reinício real da API de teste|
|CT-07|Notificações|APROVADO|E N|Duas consultas simultâneas e verificação de unicidade|
|CT-08|Layout administrativo|APROVADO|V E|Ficha, requisitos e monitor, sem nova seção lateral|
|CT-09|Portal responsivo|APROVADO|V G E|Regressão do Portal e novas seções|
|CT-10|Oito larguras|APROVADO|E|Asserção de largura do documento nos oito tamanhos, capturas representativas em dois|
|CT-11|Frequência|APROVADO|Q E U|Elegibilidade, correção e denominadores|
|CT-12|Graduação|APROVADO|Q E|Histórico, aprovação e vínculo com exame|
|CT-13|Financeiro|APROVADO|Q G|Geração, pagamentos, estorno, concorrência e extrato|
|CT-14|Automotive|APROVADO|A D S|Links compartilhados, smoke HTTP e inspeção de escopo. Sem alteração no produto, sem suíte comercial completa|
|CT-15|Migração|APROVADO|I|Aplicação isolada, reexecução e ledger|
|CT-16|Sem conteúdo institucional fictício|APROVADO|D|Dados sintéticos restritos aos testes|
|CT-17|Escopo|APROVADO|D|Revisão dos caminhos alterados e dos critérios negativos|
|CT-18|Sem destruição|APROVADO|I D|DDL aditivo e sem exclusão de registros|
|CT-19|Privacidade da exportação|APROVADO|E V|PNG inspecionado e restrição de menor|
|CT-20|Preservação funcional|APROVADO|G Q E D|Regressões pertinentes e matriz de destinos|

## Capturas reais

Organização e pessoas sintéticas. A faixa, os critérios e os números nas imagens são exclusivos do teste. A captura da jornada reúne requisitos e progresso e a da ficha mostra o feedback interno e o compartilhado.

| Tela | Desktop | Celular |
|---|---|---|
|Seleção de modalidade|[1440 px](screenshots/jornada-marcial/modalidades-1440.png)|[390 px](screenshots/jornada-marcial/modalidades-390.png)|
|Jornada, requisitos e progresso|[1440 px](screenshots/jornada-marcial/jornada-1440.png)|[390 px](screenshots/jornada-marcial/jornada-390.png)|
|Próximos passos|[1440 px](screenshots/jornada-marcial/passos-1440.png)|[390 px](screenshots/jornada-marcial/passos-390.png)|
|Configuração por faixa|[1440 px](screenshots/jornada-marcial/requisitos-1440.png)|[390 px](screenshots/jornada-marcial/requisitos-390.png)|
|Monitor de exames|[1440 px](screenshots/jornada-marcial/monitor-1440.png)|[390 px](screenshots/jornada-marcial/monitor-390.png)|
|Ficha e feedback|[1440 px](screenshots/jornada-marcial/feedback-1440.png)|[390 px](screenshots/jornada-marcial/feedback-390.png)|
|Linha do tempo|[1440 px](screenshots/jornada-marcial/linha-1440.png)|[390 px](screenshots/jornada-marcial/linha-390.png)|
|Resumo mensal|[1440 px](screenshots/jornada-marcial/mensal-1440.png)|[390 px](screenshots/jornada-marcial/mensal-390.png)|
|Retrospectiva|[1440 px](screenshots/jornada-marcial/anual-1440.png)|[390 px](screenshots/jornada-marcial/anual-390.png)|
|Prévia para exportação|[1440 px](screenshots/jornada-marcial/previa-1440.png)|[390 px](screenshots/jornada-marcial/previa-390.png)|

[Arte exportada pelo navegador em 1080 × 1920](screenshots/jornada-marcial/arte.png)
