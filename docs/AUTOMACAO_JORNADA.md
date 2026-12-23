# Recuperação de avisos da Jornada Marcial

Homologação local de 23/12/2026 · [Saídas selecionadas das execuções](qa/JORNADA_AUTOMACAO.md) · [Jornada Marcial](JORNADA_MARCIAL.md)

## Resultado e causa

Na reprodução com o código anterior e a base isolada até 087, os dois resumos de outubro estavam disponíveis. Em dezembro, após novembro vazio, o responsável só recebeu o aviso do Krav Maga. Para outro aluno, a retrospectiva de 2028 estava disponível em fevereiro de 2030, mas a caixa não trouxe o aviso. Sem uma notificação anterior na mesma série, o código só examinava o último mês ou ano civil encerrado. A primeira página também funcionava como limite de autorização para leitura. Com 235 avisos adicionados, o mais antigo ficou de fora e a API devolveu 404 ao tentar lê-lo.

A correção mantém os relatórios calculados sob demanda. Quando o mês ou ano civil fecha no fuso da escola, a consulta da Jornada passa a incluir o período se houver registros elegíveis. A primeira consulta autorizada da caixa, inclusive no Início, reconcilia os avisos. Sem acesso, a virada por si só não persiste uma mensagem. O professor não precisa gerar, publicar ou aprovar o resumo.

## Controle e compatibilidade

- A sessão no Core identifica a conta. Uma sessão pode abranger vários dependentes e terminar sem consulta da caixa. Nem login, nem emissão de convite, nem recebimento de um comunicado qualquer comprovam a reconciliação acadêmica de um aluno.
- A migration aditiva 088 cria `platform.portal_period_reconciliations`. A chave reúne organização, destinatário, aluno e UUID do vínculo autorizado no Core. A tabela referencia o aluno na escola. A aplicação recebe somente SELECT e INSERT nela. O UUID do Core é uma referência externa, sem transação distribuída.
- A primeira consulta grava o mês aberto na escola, inclusive sem atividades. Seleciona o último mês elegível por modalidade e o último ano elegível do aluno. Um período vazio não encobre outro anterior. Uma nova autorização com outro UUID tem referência própria. A visibilidade sempre exige permissão vigente.
- Para um destinatário antigo, a criação de um aviso de resumo ou retrospectiva durante o vínculo atual comprova que o sistema já reconciliou naquele mês. Usa-se o primeiro desses meses documentados para recuperar lacunas. Não se atribui ao acesso a data do relatório. Na ausência de evidência, vale a política conservadora de estreia. É impossível reconstituir todas as visitas sem registros feitas antes da 088. Os relatórios anteriores e os avisos autorizados existentes continuam disponíveis.
- A referência inicial permanece fixa. O serviço reavalia os períodos com evidências desde aquele mês e ano, inclusive os que ganharam registros tardiamente. Não percorre calendários vazios, não limita o número de períodos perdidos e não executa uma consulta por mês. O custo de leitura cresce com o histórico efetivo. Uma correção anterior ao início da cobertura atualiza o relatório, sem disparar toda a série antiga.
- A transação no banco da escola grava o controle e os novos avisos por aluno. A restrição única resolve primeiras visitas simultâneas. A requisição concorrente relê o controle vencedor. As novas chaves são inseridas em conjunto e em ordem determinística, com `ON CONFLICT DO NOTHING`. Se uma transação falhar, o próximo acesso tenta novamente. Os demais alunos já confirmados mantêm seus avisos. Uma correção que elimina a elegibilidade remove a visibilidade do aviso sem apagar a linha ou sua leitura.
- A identidade original permanece em `portal_notifications`, incluindo `academic:month:AAAA-MM:modalidade` e `academic:year:AAAA`. Sem novo cron, worker, fila, snapshot, envio externo ou mudança nos cálculos de frequência e graduação.

## Matriz AUT

**Evidências**. T corresponde ao Chromium com API e PostgreSQL isolados e relógios de teste. P corresponde à integração `test-school-period-notices.mjs`. J e W são os fluxos da Jornada e do Portal em Chromium, respectivamente. U corresponde aos testes unitários. As [saídas de T e P](qa/JORNADA_AUTOMACAO.md) usam apenas dados sintéticos.

| ID | Cenário | Resultado | Evidência |
|---|---|---|---|
| AUT-01 | Encerramento mensal | APROVADO | T. Janeiro ausente às 23h57 locais de 31/01 e presente com 1/1 na consulta de 01/02. |
| AUT-02 | Encerramento anual | APROVADO | T. Ano de teste calculado a partir do relógio. Em 31/12/2027 a última retrospectiva era 2026. Em 01/01/2028 apareceu 2027. |
| AUT-03 | Sem intervenção manual | APROVADO | T. Login e carregamento normal da página inicial produziram três avisos. A correção docente foi feita somente depois dessa medição. |
| AUT-04 | Independência da evolução | APROVADO | T. Requisições do Início incluem `notifications`, sem `progression`. DOM com dois resumos e um ano. |
| AUT-05 | Idempotência | APROVADO | T. Quatro consultas simultâneas, seis linhas de períodos e três leituras mantidas. P. Seis primeiras tentativas concorrentes. |
| AUT-06 | Correções históricas | APROVADO | T. Ausência corrigida para atraso pelo Admin, revisão 2. Dezembro passou de 1/2 a 2/2 e ano de 14/15 a 15/15. Mesmas linhas de avisos. |
| AUT-07 | Reinicialização | APROVADO | T e J. Encerramento e nova inicialização do processo da API, readiness e comparação de relatórios, referência, identificadores e leituras. |
| AUT-08 | Múltiplas modalidades | APROVADO | T. Dezembro com 1/2 e 1/1. Ano com 12/13 e 2/2, consolidado 14/15 antes da correção. |
| AUT-09 | Dependentes | APROVADO | T. Seletor de dependente alternou 100% e 0%. Após revogar o acesso acadêmico, dez avisos passaram a quatro do outro aluno. Consulta negada com 403 e leitura com 404. |
| AUT-10 | Ausência prolongada | APROVADO | T e P. Só havia setembro do Krav Maga. Retorno em dezembro recuperou outubro das duas modalidades. Novembro vazio. Recuperado também o ano sem predecessor. |
| AUT-11 | Fuso | APROVADO | T. America/Manaus. Ainda era 31/12 às 03h54 UTC de 01/01. Eventos de lados opostos da meia-noite ficaram em anos distintos. Também testada virada de janeiro. |
| AUT-12 | Continuidade | APROVADO | T. Igualdade dos registros de matrícula, graduação e conquistas. Tempo na graduação passou de 364 a 365 dias e chamadas de 13 a 14. J confirmou continuidade após retorno. |

## Matriz COR

| ID | Cenário | Resultado | Evidência |
|---|---|---|---|
| COR-01 | Estreia com histórico | APROVADO | T. Para o mesmo aluno, 20 e 6 resumos e dois anos consultáveis. Gerados apenas setembro, maio e o último ano elegível. |
| COR-02 | Estreia vazia | APROVADO | T. Uma referência persistida sem avisos, preservada no retorno. |
| COR-03 | Mês anterior vazio | APROVADO | T. No acesso de outubro, maio foi o último mês do Kung Fu com dados. |
| COR-04 | Série sem aviso anterior | APROVADO | T e P. Setembro do Krav Maga como única linha anterior. Outubro recuperado também para Kung Fu. |
| COR-05 | Vínculo posterior | APROVADO | T. Dependente sem histórico recebeu matrícula de dezembro após primeiro acesso em outubro. Recuperados dezembro e o ano correspondente. |
| COR-06 | Vários períodos vazios | APROVADO | T. Sem aviso em junho e sem avisos artificiais nos meses vazios do ano posterior para o aluno sem atividade. |
| COR-07 | Vários meses | APROVADO | T. Oito meses de intervalo, sete resumos elegíveis recuperados em uma consulta. |
| COR-08 | Vários anos | APROVADO | T. Retorno em fevereiro de 2030 recuperou 2028 e 2029 para uma conta que só tinha 2027. |
| COR-09 | Primeiro aviso anual no retorno | APROVADO | T e P. Recuperada retrospectiva de 2028 em 2030 para outro aluno, mesmo com 2029 vazio. |
| COR-10 | Mais de 200 | APROVADO | T. 252 linhas, páginas de 200 e 52, 235 sintéticas distintas, leitura da última e leitura em lote. W. 235 com mesmo timestamp, 200 + 35. |
| COR-11 | Concorrência | APROVADO | P. Seis tentativas concorrentes chegaram à mesma referência e às mesmas seis linhas, cinco não lidas. |
| COR-12 | Falha parcial | APROVADO | P. Exceção injetada depois dos INSERT e antes do COMMIT. Estado idêntico ao inicial. Nova chamada recuperou tudo. |
| COR-13 | Reinício | APROVADO | T. A referência com UUID e timestamp permaneceu idêntica após reinício real da API. |
| COR-14 | Lidas | APROVADO | T e P. Identificadores e timestamps de leitura preservados em conflito, correção e recuperação. |
| COR-15 | Correção de período | APROVADO | T. Correção auditada e posterior inclusão de atividade em novembro antes vazio. P. Recuperação de lacuna entre meses já avisados. |
| COR-16 | Dois responsáveis | APROVADO | T. Mesmo resumo de outubro com IDs distintos. Leitura de um não alterou o outro. Tentativa cruzada recebeu 404. |
| COR-17 | Vários dependentes | APROVADO | T. Links e indicadores conferidos individualmente, inclusive após troca de perfil e remoção de escopo. |
| COR-18 | Revogação e renovação | APROVADO | P. Acesso revogado sem avisos visíveis. Novo UUID gerou segunda referência e apenas o último mês e ano novos, preservando a leitura anterior. |
| COR-19 | Organizações | APROVADO | P. Mesmos UUIDs de conta e aluno em duas organizações. Cursor alheio sem resultados, leitura cruzada negada e estados independentes. |
| COR-20 | Legado | APROVADO | P. Aviso antigo lido, data de criação posterior à competência, nenhuma referência inicial. Recuperação a partir do mês comprovado sem envio de todo o histórico. T cobre estreia conservadora. |
| COR-21 | Período aberto | APROVADO | T e U. Mês e ano correntes ausentes da seleção antes das viradas. |
| COR-22 | Links do Início | APROVADO | T. Clique abriu dezembro na modalidade correta e o ano em todas as modalidades do aluno. Início com três avisos também na caixa extensa. |
| COR-23 | Retomada | APROVADO | P. Falha após inclusão de períodos em conta recorrente, seis linhas preservadas. Retomada chegou a nove e nova execução manteve as nove. |
| COR-24 | Somente internos | APROVADO | Inspeção do diff e `portal/push/worker.ts`, que exclui `academic:%`. T com push desligado. Nenhuma alteração de envio, integração ou agendamento. |
| COR-25 | Histórico prévio | APROVADO | T. Mesmos relatórios entre acesso recorrente e primeira consulta autorizada. Meses e anos preservados independentemente da lista de avisos. |

## Preservação da Jornada

| ID | Funcionalidade ou limite | Resultado | Evidência |
|---|---|---|---|
| CA-01 | Jornada por modalidade | APROVADO | J, T. Seleção de modalidade, vínculos e estatísticas independentes. |
| CA-02 | Requisitos | APROVADO | J. Permissões, revisão concorrente de regras e mudanças refletidas no monitor. |
| CA-04 | Feedback opcional | APROVADO | J. Registro docente, histórico, contexto e visibilidade distinta entre ficha e Portal. |
| CA-05 | Progresso | APROVADO | J, U. Comparação com chamadas elegíveis e transição após correção. |
| CA-06 | Monitor | APROVADO | J. Filtros e estados com dados completos, pendentes e insuficientes. |
| CA-07 | Linha do tempo | APROVADO | J, U. Ordenação, modalidades, marcos, conquista e exame sem duplicação. |
| CA-08 | Orientações | APROVADO | J. Material autorizado, orientação conforme o requisito e mudança de estado. |
| CA-09 | Resumo mensal | APROVADO | T, P. Fechamento local, comparação com a fonte e recuperação de lacunas. |
| CA-10 | Interrupção | APROVADO | J e U. Encerramento, retorno e união dos intervalos de matrícula. |
| CA-11 | Retrospectiva | APROVADO | J e T. Ano encerrado, navegação, prévia, exportação local e restrição de exportação. |
| CA-03 | Classificação individual rejeitada | APROVADO | Revisão das alterações e testes de avaliações existentes. Nenhum novo estado de técnica. |
| CA-12 | Checklist adiado | APROVADO | Revisão das alterações e J. Monitor mantido sem novo checklist, promoção ou inscrição. |

## Arquivos e contratos

Os caminhos da API abaixo são relativos a `apps/api/src/modules/martial-arts`.

| Arquivo | Responsabilidade |
|---|---|
| `progression/journey.ts` | Seleção de períodos fechados, com tratamento da primeira consulta. |
| `progression/journey-data.ts` | Calendário da escola, referência por acesso, competências com fatos ou chamadas e chaves em falta. |
| `portal/announcements.service.ts` | Vínculo atual, gravação transacional, escopos, contagem, consulta por cursor e leitura. |
| `portal/controller.ts` | Validação do UUID opcional de paginação. |
| `apps/martial-arts-web/src/lib/portal-proxy.ts` | Repasse de `before` somente na rota da caixa. |
| `apps/martial-arts-web/src/components/PortalApp.tsx` e `styles/portal-journey.css` | Histórico em ambas as direções, retorno ao topo da lista, área de toque e filtro. |
| `packages/database/migrations/martial-arts/088_portal_period_reconciliations.sql` | Nova tabela do controle de reconciliação. Nenhuma alteração de migration anterior. |
| `apps/api/scripts/test-martial-journey.mjs` e novo `test-school-period-notices.mjs` | Testes unitários e integração transacional, incluindo AUT-10. |
| `apps/martial-arts-web/scripts/test-portal-journey.mjs` | Paginação real com empate de data, teclado e leitura. |
| `packages/database/scripts/test-martial-portal-browser.mjs` | Seletores da rotina atual, limpeza da referência apenas da organização sintética e execução focada de notificações sob a política vigente de certificados. |
| `docs/PROJECT_STATUS.md`, `docs/JORNADA_MARCIAL.md`, `docs/requirements/MARTIAL_ARTS_PORTAL.md` | Estado, política de recuperação e instruções da caixa. |

`GET /portal/notifications` aceita `unread=true` e `before=<nextCursor>`. O proxy do site usa o prefixo `/api`. A API retorna até 200 itens por página, lê um a mais para detectar continuação e ordena por data de criação e UUID. O cursor é resolvido dentro do conjunto autorizado. O contador é global para a caixa autorizada. `POST /portal/notifications/read/:notificationId` e `POST /portal/notifications/read-all` mantêm CSRF e validam a visibilidade sem limitar a consulta aos 200 primeiros. A leitura coletiva exige ação explícita. `GET /portal/dependents/:studentId/progression` continua calculando os mesmos relatórios. Os links preservam o aluno na rota, `resumo` no período e `modalidade` nos mensais.

## Capturas

Chromium com dados sintéticos, sem mockup. As verificações de largura compararam o documento com a área visível em 320, 360, 390, 430, 768, 1024, 1440 e 1920 px. A inspeção das capturas de 390 e 1440 px incluiu o retorno à primeira página e o contraste dos botões nos dois temas. A aprovação estética da escola permanece em aberto.

| Cenário | Desktop | Celular |
|---|---|---|
| Resumos após ausência | [1440](screenshots/jornada-automacao/mensais-1440.png) | [390](screenshots/jornada-automacao/mensais-390.png) |
| Outubro em duas modalidades | [1440](screenshots/jornada-automacao/sem-anterior-1440.png) | [390](screenshots/jornada-automacao/sem-anterior-390.png) |
| Anos recuperados | [1440](screenshots/jornada-automacao/anuais-1440.png) | [390](screenshots/jornada-automacao/anuais-390.png) |
| Fim da primeira página | [1440](screenshots/jornada-automacao/historico-1440.png) | [390](screenshots/jornada-automacao/historico-390.png) |
| Página de avisos antigos | [1440](screenshots/jornada-automacao/anteriores-1440.png) | [390](screenshots/jornada-automacao/anteriores-390.png) |
| Retorno, tema claro | [1440](screenshots/jornada-automacao/claro-1440.png) | [390](screenshots/jornada-automacao/claro-390.png) |

## Execução técnica

Os comandos abaixo identificam os executores e as opções usados. As execuções em contêiner montaram as fontes e scripts atuais, inclusive os manifests para evitar o conjunto antigo de 15 testes do Admin. Os processos Chromium usaram o serviço `portal-browser` com `--no-deps`, diretório de evidências temporário em `/qa` e as dependências já disponíveis no workspace. As bases foram verificadas como `platform_core_test`, `martial_arts_test` e `automotive_test`. Nenhum ensaio de escrita usou o banco local de operação.

```sh
bash infra/scripts/compose-local.sh config -q
# No db-test, com PLATFORM_DB_CLUSTER=test
node packages/database/scripts/migrate.mjs martial-arts
node packages/database/scripts/migrate.mjs martial-arts
node packages/database/scripts/migrate.mjs martial-arts --status
# Em /workspace/apps/api do db-test, com NODE_ENV=test
pnpm test:unit
node --import tsx scripts/test-school-period-notices.mjs
unset MARTIAL_ARTS_ASSESSMENT_KEYS MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY
for n in progression attendance enrollments assessments finance finance-concurrency dashboard store
do
  node --import tsx "scripts/test-school-$n.mjs"
done
# Em /workspace/apps/admin do db-test
pnpm test:unit
# Em /workspace do portal-browser, com o cluster de testes
MARTIAL_FLOW=0 node apps/martial-arts-web/scripts/test-portal-journey.mjs
MARTIAL_FLOW=1 node apps/martial-arts-web/scripts/test-portal-journey.mjs
node packages/database/scripts/test-portal-pwa-browser.mjs
SCHOOL_CHECKIN=1 node packages/database/scripts/test-school-class-browser.mjs
PORTAL_NOTIFICATIONS_ONLY=1 CLAMAV_HOST=szt-cor-scan node packages/database/scripts/test-martial-portal-browser.mjs
# No host, para os workspaces já em execução
for app in api admin martial-arts-web
do
  docker exec -w "/workspace/apps/$app" "meuprojeto-$app-1" pnpm check
  docker exec -w "/workspace/apps/$app" "meuprojeto-$app-1" pnpm build
done
git diff --check
```

- **Testes permanentes.** API 33/33 e Admin 18/18, incluindo as 12 entradas e a separação Automotive. Nove roteiros de integração PostgreSQL passaram, incluindo o de períodos. Os dois fluxos `MARTIAL_FLOW`, o PWA, o check-in e a execução de notificações passaram em Chromium com seus servidores locais. W cobriu login, logout, navegação móvel e desktop, extrato, agenda, biblioteca, conquistas, eventos, certificados históricos, carteirinha, conta e responsável. O teste de check-in percorreu `?presenca=1`, escopo, CSRF, confirmação, duplicidade e revogação. A captura física de um QR pela câmera não fez parte do teste.
- **Viradas de período.** T foi uma reprodução complementar local. Usou `python3 node_modules/.reorg/audit-aut/assemble.py` e `bash node_modules/.reorg/audit-aut/run.sh 1`, montando um roteiro temporário gerado a partir dos fluxos existentes com novos alunos e vínculos sintéticos. Relógios limitados à API de teste e ao PostgreSQL descartável do projeto `szt-audit-aut`, com deslocamento relativo e escola configurada em America/Manaus. O sistema operacional não teve seu relógio alterado. O roteiro temporário não é uma dependência do produto nem integra o repositório. Os casos permanentes U e P reproduzem a seleção e a lacuna de outubro sem deslocar relógios.
- **Infraestrutura.** A instalação incremental a partir de 087, a reexecução pelo migrador e o ledger confirmaram 088 em teste. Health e readiness da API de teste responderam 200, com os três bancos disponíveis. Checks e builds de API, Admin e site/Portal, configuração Compose e verificação de diff passaram. Os serviços locais preexistentes foram mantidos. Encerradas apenas as instâncias temporárias dos testes.
- **Ocorrências.** O primeiro teste de avaliações herdou chave ativa do contêiner. A repetição isolada sem essas variáveis cumpriu a pré-condição do teste. Foram corrigidos o botão de avançar que faltava na primeira execução, a seleção do aluno na verificação dos três avisos e os seletores desatualizados de rotinas na suíte de navegador. A modalidade no editor fica dentro de “Público autorizado”.
- **Ressalva de regressão.** O ClamAV do ambiente já estava sem resposta. O PDF permaneceu em quarentena com 409. A validação usou `clamd` temporário na rede de teste com as assinaturas locais montadas em modo somente leitura, sem desativar o scanner. Houve também um timeout de conexão em uma tentativa. A suíte histórica sem filtro chegou a exigir 201 na emissão de certificado e recebeu 403, conforme a decisão de manter só o recebimento. Esse roteiro integral continua **REPROVADO** nessa expectativa antiga. A variante focada `PORTAL_NOTIFICATIONS_ONLY=1` valida explicitamente o bloqueio 403 e prossegue pelas verificações de avisos, destinatários, menores, vencimentos, isolamento, leitura e revogação. Terminou com código zero. O caminho original de emissão não foi habilitado. A política de certificados e o serviço ClamAV preexistente ficaram fora das alterações.
- **Escopo visual.** Huashu Design indisponível. Mantido o padrão atual do Portal com dois controles contextuais apenas quando há outra página.

## Operação e aceite

**APROVADO COM RESSALVAS** para a correção local. AUT 12/12 e COR 25/25 aprovados. A ressalva se refere à suíte histórica de emissão e à disponibilidade do scanner local. Não houve alteração de produto no Admin, no site institucional, no Automotive ou nos serviços financeiros. A validação não equivale à homologação humana nem à ativação operacional.

A recuperação confiável exige 088 após 087. Ambas foram tratadas somente em ambientes de teste. Verificar o ledger antes de uma aplicação futura autorizada. A tabela é aditiva e pode permanecer presente se for preciso voltar à versão anterior da aplicação. Sem 088 não se pode garantir o registro de acesso vazio. Não houve backfill indiscriminado, mudança de registros reais, commit ou deploy.

Para conferir em ambiente de teste migrado, entrar com uma conta sintética autorizada, abrir o Início após a virada e clicar nos avisos de mês e ano. Na Central, avançar por **Ver avisos anteriores**, marcar uma linha antiga, retornar por **Avisos mais recentes** e conferir o filtro de não lidas. Ao trocar de aluno, conferir o destinatário no resumo. A caixa do responsável mantém os dependentes autorizados identificados por nome.
