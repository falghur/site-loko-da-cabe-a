# Portal do aluno — operação (GOAL 15B.1)

## Como se orientar no Portal

No computador, use a coluna lateral. No celular, a barra inferior reúne **Início**, **Frequência**, **Evolução**, **Financeiro** e **Avisos**, conforme as permissões. Abra **Mais** no topo para acessar agenda, técnicas e rotinas, carteirinha, conquistas, eventos, certificados, perfil do aluno, loja, compras e conta quando disponíveis. O avatar abre a conta e a saída da sessão. Responsáveis podem selecionar um dependente no cabeçalho e consultar os vínculos na seção **Acessos escolares** do Início.

Em **Frequência**, o anel representa o mês corrente. O segundo seletor muda o histórico e o calendário. Um traço indica ausência de chamadas computadas. Um dia vazio indica somente que não há registro nessa consulta. Use **Mostrar mais** para consultar os registros anteriores.

Em **Evolução**, escolha a modalidade para conferir a graduação, a permanência, a sequência cadastrada e as avaliações compartilhadas. Um nível sem correspondência na sequência não recebe a cor de uma faixa oficial. As abas preservam currículo, biblioteca e histórico. Os resultados dependem da avaliação do professor.

Em **Financeiro**, abra uma cobrança para conferir os valores, pagamentos, eventuais descontos e estornos. **Minhas compras** leva ao histórico vinculado. Em **Avisos**, abra a informação pelo título. O filtro de não lidas e as ações de leitura são independentes do acesso ao destino.

Consulte o [relatório e as capturas do redesign](../PORTAL_JORNADA.md).

## Presença pelo Portal

O QR fixo leva a `/portal/?presenca=1`. Entre com a conta do próprio aluno, confira turma, dia e horário e confirme a aula. Responsáveis não podem confirmar em nome do dependente. A confirmação exige matrícula e vínculo ativos, aula elegível, janela aberta, sessão do Portal e CSRF. Abrir o link sozinho não registra presença. Se não aparecer a aula esperada, consulte o professor. O sistema não pede localização.

A Loja, quando disponível, usa o fluxo público de solicitação com retirada na escola. Acesso à conta e gerenciamento administrativo permanecem separados. Veja a [operação integrada](../SHEN_ADMIN.md).

## Jornada e comunidade no GOAL 20

O início usa o perfil selecionado. A apresentação opcional guarda apenas a etapa no navegador, separada por conta e dependente. Nos perfis com escopo financeiro, o resumo considera a mensalidade em aberto de vencimento mais antigo do aluno. Os demais débitos ficam em Financeiro.

Em **Evolução**, abra uma faixa e consulte os materiais disponíveis. Em **Técnicas e rotinas**, selecione modalidade, categoria e lista. O servidor revalida a autorização antes da operação. Salvar, consultar ou repetir um trecho não comprova domínio. O vídeo continua usando a reprodução privada. A leitura confirmada registra a revisão apresentada e não substitui assinatura ou autorização legal.

Os convites pessoais podem ser revogados na biblioteca. A indicação, as perguntas e as pesquisas dependem de acesso pessoal adulto e matrícula ativa. O questionário de satisfação registra a identificação e não deve coletar dados médicos. Desafios mostram o total coletivo. Exportação da retrospectiva para menores permanece indisponível. Veja o [guia de comunicação](MARTIAL_ARTS_COMMUNICATION.md).

## Minha graduação · GOAL 19C

**Evolução** apresenta permanência na faixa, estudo e domínio técnico separadamente, além do histórico de avaliações compartilhadas. **Currículo** organiza os módulos por faixa e público, indica o próximo conteúdo e permite retomar o vídeo na biblioteca. **Técnicas e rotinas** mantém a exploração independente e **Histórico de graduações** apresenta as mudanças oficiais.

Um responsável com vínculo acadêmico consulta somente os dependentes autorizados. Apenas o próprio aluno registra a consulta. A situação financeira restringe os materiais conforme a política da biblioteca e não impede a avaliação pelo professor. A graduação depende da avaliação e aprovação do professor.

Consulte [regras e indicadores](MARTIAL_ARTS_CURRICULUM.md).

## Minha evolução · GOAL 19B

No portal, escolha o aluno e abra **Evolução**. O seletor de modalidade alterna a faixa, a próxima graduação, o tempo cumprido, a previsão e o histórico oficial. O responsável precisa de acesso acadêmico ao dependente selecionado. A autorização financeira sozinha não concede essa consulta.

O cálculo usa a data do evento oficial vigente e o dia local da escola. Os meses são de calendário. Quando não existe o mesmo dia no mês de destino, usa-se o último dia daquele mês. Sem data oficial, o portal não estima a partir da matrícula. A faixa máxima e níveis sem correspondência não recebem um prazo fictício.

A barra mede somente o tempo de permanência. Concluir rotinas ou alcançar 100% não altera a graduação. A graduação depende da avaliação e aprovação do professor. A permissão de acesso à biblioteca e a elegibilidade financeira continuam independentes da visualização do histórico.

O portal usa a autenticação central de `platform_core`; os dados escolares continuam em `martial_arts`. O portal só atende à organização Martial Arts definida explicitamente em `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID`. Não escolha automaticamente uma organização nem reutilize uma configuração de Automotive.

## Preparar o ambiente local

1. Confirme que `core/012_student_portal_auth.sql` foi aplicada:

   ```bash
   dc --profile tools run --rm db-tools --filter @platform/database status core
   ```

2. Em `.env`, configure `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` com o UUID da organização escolar autorizada. API e site público precisam apontar para a mesma organização.
3. Use um papel escolar aprovado que tenha `martial_arts.portal.manage`. A migration concede a permissão ao papel `martial_arts_owner` quando ele existe. Para outro papel, a concessão é explícita:

   ```bash
   dc --profile tools run --rm db-tools --filter @platform/database auth:provision role-permission martial_arts_owner martial_arts.portal.manage
   ```

4. Recrie API, Admin e site Martial Arts após alterar Compose ou `.env`:

   ```bash
   dc up -d --wait api admin martial-arts-web
   curl -fsS http://localhost:3000/health/ready
   ```

## Conceder acesso

No Admin, selecione a organização Martial Arts e abra **Portal do aluno**. A pessoa pode usar e-mail cadastrado ou usuário emitido pela escola; e-mail não é obrigatório. Confirme identidade e contato antes de gerar convite. O convite inicial continua com entrega manual.

- **Aluno:** escolha um ou vários alunos. Cada convite do lote é individual. Conta própria para menor exige autorização expressa da escola e não recebe escopo financeiro.
- **Responsável ou pagador:** escolha uma pessoa do cadastro de responsáveis. Para liberar dados escolares ou financeiros de um dependente, confirme o vínculo e as permissões no cadastro escolar. Relações familiares, por si só, não concedem acesso.
- **Conta independente:** um responsável pode ativar a própria conta sem liberar dados de alunos. Um convite posterior pode vincular dependentes confirmados.
- **Escopos:** dados pessoais básicos, informações acadêmicas e financeiro são independentes. Nesta versão o financeiro é somente uma autorização; não há painel nem notificações de pagamentos.

Copie cada link na tela de criação. O token só aparece no fragmento da URL, fica armazenado como digest e é válido por sete dias e um uso. Pode ser revogado ou substituído por outro. Links não são exibidos de novo após sair da tela.

## Acesso e recuperação

O aluno ou responsável entra em `/portal/login/` usando e-mail ou usuário. A ativação inicial define a senha. `/portal/` lista somente dependentes autorizados; `/portal/alunos/{id}/` mostra os escopos concedidos. `/portal/perfil/` permite alterar senha e encerrar as outras sessões.

O aluno não precisa confirmar o e-mail. O endereço da conta deve coincidir com o de um convite de ativação conferido pela secretaria e consumido pela própria pessoa na mesma escola, ou ter sido confirmado anteriormente. Ao solicitar o link, a API aproveita a data da conferência da secretaria se necessário. Contas suspensas, com vínculo administrativo ou sem endereço elegível não recebem o link. A alteração do e-mail remove a confirmação anterior.

Em **Esqueci minha senha**, informe e-mail ou usuário. A resposta é genérica. Os links de e-mail são individuais, expiram em uma hora e são substituídos ao emitir outro. O banco guarda apenas o resumo criptográfico. Cada fluxo permite até três pedidos por identificador e quinze por endereço de rede em quinze minutos, com um minuto entre emissões por conta. A troca de senha invalida o link e a recuperação por e-mail encerra as sessões. A entrega é assíncrona no processo da API, sem fila persistente. Se houver falha, solicite novo envio. Em produção configure a origem HTTPS da escola e o SendPulse conforme o README. No Docker local use o Mailpit.

Para repetir o cenário de recuperação com bancos de teste provisionados e migrados, use a imagem de navegador reconstruída a partir da versão atual. A instância de Mailpit deste teste não expõe portas no host.

```bash
bash infra/scripts/compose-local.sh build portal-browser
bash infra/scripts/compose-local.sh up -d --wait mailpit-test postgres-test
bash infra/scripts/compose-local.sh run --rm -e PORTAL_EMAIL_TEST_ONLY=1 portal-browser --filter @platform/database martial-portal:browser:test
```

Para recuperação assistida, localize a conta no painel, confirme a identidade e gere um link válido por uma hora. Entregue-o diretamente por um canal autorizado. O link é de uso único; ao concluir, as outras sessões do portal são revogadas. A tela de login não revela se um e-mail está cadastrado.

Contas podem ser suspensas e restauradas. A suspensão revoga imediatamente as sessões do portal. **Revogar vínculo** remove o acesso daquele dependente sem desativar os outros vínculos da conta. Emissões, confirmações, mudanças de estado, revogações e recuperações são auditadas.

## Segurança e limites

- Sessões administrativas e do portal são isoladas; cookies são HttpOnly e mudanças usam CSRF e validação de origem.
- A API revalida organização, escopo e vínculo escolar antes de exibir dados pessoais ou acadêmicos. A tentativa de abrir outro aluno é negada.
- Avaliações de saúde não são expostas. Não há cadastro público irrestrito, SMTP, login social, pagamento online, matrícula automática ou associação automática de responsáveis. O acesso financeiro é independente do acesso acadêmico e precisa ser concedido explicitamente.
- Migrations e testes usam as credenciais de cada banco. Use exclusivamente `platform_core_test` e `martial_arts_test` para testes; não crie pessoas fictícias no banco operacional.

## GOAL 15B.2 — Painel acadêmico

Após entrar, um usuário com escopo acadêmico vê o resumo do aluno selecionado em `/portal/alunos/{id}/`. As páginas `/frequencia/`, `/horarios/` e `/progresso/` mostram chamadas, horários e histórico de graduações. Responsáveis com vários dependentes podem trocar o aluno pelo seletor do portal; cada consulta verifica novamente o vínculo e `academic_access`.

A frequência de matrícula legada sem acordo contratado considera somente chamadas persistidas `present`, `late` e `absent` em aulas iniciadas; futuras, canceladas, não marcadas e justificadas não contam como ausência. Para acordos contratados, somente os horários semanais salvos no snapshot dentro da vigência criam obrigações de frequência. Aulas extras ficam fora do percentual; uma reposição válida é atribuída à falta original e contada uma vez. Sessões de outras turmas ou sem contrato não viram faltas. Como não há estado separado para fechamento da chamada, a marca persistida continua sendo a referência disponível.

Os endpoints são somente leitura e retornam apenas os campos necessários ao portal. Não exibem dados financeiros, avaliações de saúde, notas internas ou dados de colegas. A conta com permissão somente financeira não recebe acesso acadêmico. As respostas são privadas e não armazenadas em cache. Horários recorrentes futuros são calculados até 90 dias; históricos de chamada e graduação são limitados a 300 registros cada.

Se não houver matrícula, chamada ou graduação registrada, o portal mostra estado vazio e não inventa informação. A operação local usa `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` igual na API e no site, com papel escolar autorizado conforme a seção de preparação acima.

Evidências e limitações estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15b2--painel-acadêmico-do-portal).

### Frequência e horários contratados — GOAL 15B.2.1B

O resumo acadêmico mostra o nome do plano, modalidades, limite semanal, horários contratados e vigência. O portal nunca recebe nem exibe o preço acordado. A grade vem dos snapshots do acordo e só mostra horários efetivos na data consultada; a API valida novamente a sessão do portal, organização, aluno autorizado e escopo acadêmico.

A frequência do portal usa os mesmos horários contratados e a regra de reposição do histórico administrativo. Aula extra não aumenta o percentual, uma reposição não conta duas vezes e uma aula sem contrato, cancelada, futura ou sem chamada não entra no total. Matrículas legadas sem snapshot mantêm o comportamento anterior. A migration aditiva `martial-arts/043_membership_agreements_and_attendance.sql` foi aplicada localmente depois da validação em `_test`.

### Solicitações contratuais — GOAL 15B.2.1C

O convite pode conceder expressamente a adultos ou responsáveis com vínculo confirmado a permissão de solicitar mudanças contratuais. A permissão é independente de dados acadêmicos e financeiros; contas individuais de menores não a recebem. A pessoa autorizada consulta o plano e os horários e descreve a mudança de plano, modalidade ou horários. Há no máximo uma solicitação pendente por aluno; ela pode ser cancelada antes da decisão. O portal não exibe valores financeiros.

Em **Portal do aluno**, a escola revisa a solicitação e o contrato registrado no momento do pedido. A aprovação exige permissões de gestão do portal, matrículas e financeiro, seleção de plano e horários atuais e vigência explícita. O acordo existente é substituído somente quando selecionado; rejeitar ou cancelar não altera contrato, horários nem cobranças. A aprovação usa o serviço de acordos e não emite cobrança operacional.

O fluxo não permite que o aluno ou responsável altere plano, matrícula, horários ou chamada. Evidências do Chromium, limites de compatibilidade e estado local estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15b21b--acordos-horários-contratados-e-frequência).

### Área financeira e histórico da loja — GOAL 15B.3

`/portal/financeiro/` mostra acordos e preços efetivamente contratados, cobranças, descontos gravados na cobrança, pagamentos ativos e estornos, saldo e vendas da loja. A visão familiar agrupa somente dependentes com autorização financeira e permite filtrar um dependente; cada cobrança é consultada uma vez por seu ID. Uma conta individual de menor é bloqueada na API para qualquer resposta financeira, mesmo diante de um vínculo inconsistente. A permissão acadêmica não libera o financeiro, e o pagador com acesso somente financeiro não recebe dados acadêmicos.

O portal é somente leitura. Não recalcula valores pelo preço atual do catálogo nem cria cobranças. Valores de venda só aparecem por vínculo explícito da venda com o aluno autorizado; pedidos públicos sem vínculo escolar não são associados por nome ou telefone. O schema atual não mantém arquivos ou registros de recibos e não associa reservas abertas a aluno/responsável; esses elementos não são inferidos nem expostos. Reversões de vendas são identificadas na lista. Esta área não implementa elegibilidade de conteúdo, pagamento online, descontos novos ou um mecanismo de cobrança.

Uma futura regra de acesso a treinamento privado deve consultar as matrículas e acordos vigentes, inclusive modalidades combinadas, vigência e suspensão; considerar parcelas de mensalidade registradas, vencidas ou ainda não vencidas, pagamentos parciais, estornos e isenções existentes; e avaliar cada aluno autorizado separadamente dentro de uma família. Taxas de graduação e compras da loja não são indicadores de adimplência de mensalidade. Essa regra não foi implementada neste GOAL.

### Biblioteca privada de treinamento — GOAL 15C.1

`/portal/alunos/{id}/biblioteca/` exige sessão autenticada e acesso acadêmico autorizado ao aluno. Cada consulta revalida o vínculo; responsáveis sem matrícula própria não recebem acesso independente. Somente materiais publicados e direcionados à modalidade matriculada, graduação oficial atual ou anterior, idade e turma autorizada são listados. A posição oficial define os níveis anteriores. Para sequências antigas sem posição oficial, vale a ordem cadastrada quando ambos os níveis não possuem posição. Níveis futuros exibem apenas os dados da faixa e o bloqueio. Um mesmo material pode ser associado a várias combinações sem duplicar seus arquivos. Alunos em modalidades independentes são avaliados separadamente. Matrícula ativa e vigência também são verificadas.

A escola configura a política e habilita o acesso em etapas separadas. A aba Técnicas e rotinas reúne busca, filtros e player. O POST autenticado em `/portal/training-library/{aluno}/materials/{material}/progress/{arquivo}` registra a posição em segundos por aluno e arquivo. A retomada é independente das avaliações da aba Evolução e dos registros em Histórico de graduações. A API revalida também capa, vídeo, PDF e progresso. Publicações com aviso habilitado aparecem na caixa interna dos destinatários elegíveis enquanto o acesso estiver vigente.

### Avisos e notificações — GOAL 15B.4

O Admin permite manter avisos como rascunho, publicado ou arquivado, definir início e expiração opcional e revisar a audiência antes de publicar. Os filtros combinam seleção de alunos, modalidade, turma, graduação e público adulto/infantil; responsáveis autorizados podem ser incluídos. A API resolve alunos e contas habilitadas no servidor dentro da organização. Publicação cria notificações internas vinculadas ao aviso.

O Início preserva três avisos recentes do aluno selecionado. A Central permite avançar para avisos anteriores e voltar aos mais recentes. `GET /portal/notifications` aceita `before` com o UUID recebido em `nextCursor` e mantém `unread=true`. Cada página contém até 200 itens. A ordem considera data de criação e identificador. O contador e a leitura em lote abrangem o conjunto autorizado. O histórico da [Jornada Marcial](../AUTOMACAO_JORNADA.md) permanece independente da paginação e do estado de leitura.

O portal apresenta contador, histórico, filtro de não lidas, leitura individual ou em lote e links internos. A leitura é independente por conta e dependente. Toda consulta e alteração revalida os grants atuais; revogação de vínculo oculta de imediato as notificações relacionadas. A identificação de dependente só é incluída para um acesso autorizado.

As notificações automáticas cobrem mensalidades recorrentes próximas ou vencidas, pagamentos não estornados, graduação registrada, decisão de solicitação contratual e pedido da loja pronto para retirada quando há vínculo explícito com aluno. Cada tipo pode ser desligado por configuração; lembretes de mensalidade aceitam antecedência configurável de 0 a 30 dias. Uma chave única por evento evita repetição. A criação ocorre na leitura autenticada do inbox, sem processo worker dedicado. Financeiro exige escopo financeiro, decisões contratuais exigem escopo contratual e graduação exige escopo acadêmico. Menores com conta individual nunca recebem financeiro. A implementação não cria cobranças nem envia e-mail, WhatsApp, push ou mensagem direta. Detalhes da migration, validação e limites estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15b4--avisos-e-notificações-internas-do-portal).

### Rotinas estruturadas de treinamento — GOAL 15C.2

Em Minha graduação → Técnicas e rotinas, estudantes elegíveis podem consultar rotinas publicadas para sua matrícula vigente, modalidade, graduação atual ou anterior, faixa etária e turma autorizada. A tela apresenta descrição, duração, frequência recomendada e exercícios na ordem definida, com instruções, parâmetros e tipo de supervisão. Materiais vinculados continuam usando a autorização individual da biblioteca; a rotina não torna anexos ou vídeos públicos.

O estudante pode iniciar ou retomar uma sessão, marcar exercícios e concluir após marcar todas as etapas. O histórico e a contagem ficam separados por modalidade. Sessões preservam snapshots mesmo quando uma rotina muda ou é arquivada. A conclusão é autorrelatada: não cria chamada, avaliação de instrutor ou requisito automático de graduação.

Responsáveis autorizados podem visualizar o histórico e as rotinas elegíveis de seus dependentes, mas não podem iniciar ou alterar uma sessão por eles. Um responsável sem matrícula própria não recebe rotinas independentes. Matrícula suspensa/encerrada, vínculo revogado, incompatibilidade de graduação ou referência privada sem autorização bloqueiam o acesso.

O acesso estudantil permanece desabilitado até que a política do GOAL 15C.3 esteja configurada e ativada. Ver implementação, migration e evidências em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15c2--rotinas-estruturadas-de-treinamento).

### Elegibilidade por mensalidade — GOAL 15C.3

Cada leitura de material, anexo, vídeo ou rotina revalida a matrícula e a elegibilidade financeira por modalidade. Estorno e revogação de isenção valem na próxima requisição; o histórico de sessões permanece preservado. O portal mostra mensagem neutra para menores e contas sem permissão financeira. Aluno adulto com escopo financeiro autorizado pode ver o motivo e link para o financeiro. A política fica desligada por padrão. Ver migration, cenários e limitações em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15c3--elegibilidade-da-biblioteca-por-mensalidade).

## Minha Evolução — GOAL 15C.4

Na página de progressão, Minha Evolução mostra avaliações publicadas por modalidade, data, graduação registrada, resultados e feedback compartilhado. Séries de resultados são agrupadas somente quando modelo, critério, nome e escala coincidem. As notas internas ficam restritas à administração.

Alunos e responsáveis com acesso acadêmico autorizado consultam o histórico. A permissão financeira isolada não concede acesso. Cada leitura revalida sessão, conta, dependente e escola. A restrição financeira da biblioteca não impede a consulta desse histórico acadêmico.

## Minhas Conquistas — GOAL 15D

Alunos e responsáveis com acesso acadêmico consultam conquistas verificadas por modalidade, com data e mensagem de reconhecimento. Metas visíveis e ainda não alcançadas mostram progresso calculado dos registros oficiais. Conquistas ocultas só aparecem após a concessão. A página é somente leitura e revalida a autorização acadêmica em cada pedido. O acesso ao histórico não depende da elegibilidade financeira da biblioteca.

## Eventos — GOAL 15E.1

O portal lista eventos publicados elegíveis, detalhes e disponibilidade de inscrição. Adultos elegíveis podem solicitar inscrição para si; responsáveis precisam de autorização contratual explícita para cada dependente. Solicitar não confirma presença nem cria cobrança. Aprovação administrativa de evento pago pode registrar a cobrança separada prevista, e dados financeiros só aparecem a contas com permissão financeira. O portal mostra estado da inscrição e participação histórica confirmada; aluno e responsável não podem confirmar presença ou conclusão.

## Meus Certificados — GOAL 15E.2

Estudantes e responsáveis com acesso acadêmico autorizado podem consultar os certificados emitidos para o aluno e baixar seus PDFs autenticados. O portal não permite emitir certificados nem registrar presença. A autorização financeira isolada não libera esta área e a política de mensalidade da biblioteca não condiciona o acesso. Sessão, escola, estudante e vínculo são revalidados em cada solicitação; acesso a PDF de outro aluno é negado. A página pública de verificação do QR apresenta somente o estado de autenticidade e não revela nome ou outras informações pessoais. Consulte migrations, cenários e limites em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15e2--certificados-digitais-e-verificação-de-autenticidade).

## Turmas e horários contratados — GOAL 15E.3

Uma turma pode reunir alunos com limites semanais diferentes. Em **Horários**, cada aluno consulta os horários selecionados no seu acordo. Em **Frequência**, a chamada regular é vinculada ao horário contratado. Aulas extras e reposições autorizadas mantêm suas regras de crédito. Um plano combinado mantém os horários acadêmicos por modalidade.

## Minha Carteirinha — GOAL 15F

Em cada perfil acadêmico, **Minha Carteirinha** mostra o nome do aluno, o identificador escolar quando disponível, a instituição e seu logo existente. Cada modalidade tem sua situação de matrícula, graduação oficial atual e data de início registrada. Matrículas futuras não aparecem. Matrículas encerradas ou suspensas aparecem com seu estado correspondente. A consulta não usa mensalidades ou permissões financeiras.

O aluno e cada responsável com autorização acadêmica vigente podem acessar a carteirinha do dependente. A API revalida sessão, organização e vínculo a cada pedido e responde sem cache. O cartão não inclui documentos pessoais, contato, nascimento, saúde ou financeiro. Identificadores com formato de CPF são omitidos. A escola ainda não possui vínculo autorizado entre aluno e foto privada no cadastro atual, então a carteirinha é exibida sem foto.

## Instalação e notificações push — GOAL 15G

O portal pode ser instalado a partir de `/portal/`. Em iPhone ou iPad compatível, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. Para receber Web Push em iOS/iPadOS, abra o app instalado e solicite acesso em **Minha conta → Notificações no dispositivo**. A permissão só é solicitada por ação do usuário. Quando uma atualização está disponível, **Atualizar portal** aplica a nova versão e recarrega a página.

A produção requer HTTPS na origem do portal, incluindo os caminhos `/portal/` e `/api/portal/`. O service worker controla apenas `/portal/` e guarda os ícones e a página offline genérica. A sessão, as APIs e as páginas privadas dependem da rede.

O push exige simultaneamente configuração de VAPID no serviço API, `PORTAL_PUSH_ENABLED=true` e a habilitação em **Avisos e notificações do portal → Notificações push**. Configure `PORTAL_PUSH_VAPID_SUBJECT` com um e-mail de contato precedido de `mailto:` ou uma URL HTTPS institucional. Gere um par uma vez e armazene-o em configuração local privada ou no gerenciador de segredos da hospedagem. Exemplo de geração local com a imagem de desenvolvimento atual, gravando em arquivo privado em vez de imprimir as chaves:

```sh
umask 077
docker compose -f compose.yaml -f compose.dev.yaml exec -T -w /workspace/apps/api api \
  node -e 'const k=require("web-push").generateVAPIDKeys(); process.stdout.write("PORTAL_PUSH_VAPID_PUBLIC_KEY="+k.publicKey+"\nPORTAL_PUSH_VAPID_PRIVATE_KEY="+k.privateKey+"\n")' \
  > .env.portal-push.local
```

Transfira os dois valores para a configuração privada usada pelo Compose e recrie o serviço API. Mantenha o mesmo par entre recriações. Ao trocar as chaves, reative as assinaturas no dispositivo. Uma assinatura é vinculada à sessão que a habilitou e deixa de receber ao sair, expirar ou ter a conta suspensa. Um novo login pode reativar o dispositivo em **Minha conta**. Preferências do dispositivo não mudam o histórico interno.

O alerta na tela bloqueada é genérico. A abertura leva à central autenticada, que revalida a sessão. A validação física em Android e iOS permanece pendente.

## Aplicação visual do portal — GOAL 17F

As páginas autenticadas usam o shell A+ estrutural com a identidade Contemporary Tradition da escola: cabeçalhos e títulos consistentes, navegação para desktop e uma barra compacta no celular, filtros/estados existentes, foco visível e temas claro e escuro. O portal público de entrada mantém recuperação e ativação separadas da navegação privada. A escolha de tema é somente uma preferência de interface; não armazena credenciais ou concede acesso.

O início combina apenas dados retornados pelos endpoints autorizados que já existiam: matrícula e modalidades, próximo horário quando disponível, graduação, frequência, conquistas e notificações. Ações rápidas levam às páginas já autorizadas. Responsáveis mantêm o seletor de dependente; o perfil preserva atualização de senha e encerramento de sessões. A navegação prioriza Início, Treinos, Evolução, Agenda e Mais em telas pequenas. Nenhuma regra de negócio, contrato de API, permissão ou dado foi criado para esta aplicação visual.

A implementação não mudou o manifest, o service worker, o escopo `/portal/`, os ícones ou a lista de cache. O cache continua restrito aos itens públicos offline previstos; sessão, APIs e conteúdo autenticado continuam exigindo rede e sem cache privado. Web Push permanece opt-in por ação, subordinado à configuração do servidor e da escola; nenhum push foi enviado nesta validação. Consulte os resultados locais e os limites em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-17f--portal-do-aluno-e-pwa-concluído-tecnicamente-aprovação-visual-pendente) e as [capturas Chromium](../screenshots/goal17f/README.md).

### Família e documentos

No início, abra o resumo acadêmico de cada dependente autorizado para conferir graduação, aulas e chamadas do mês. As aulas canceladas ou remarcadas aparecem destacadas. A matrícula suspensa não alimenta a agenda contratada.

Em **Documentos e orientações**, escolha a modalidade. O atalho corresponde ao filtro da biblioteca. Um evento com inscrição confirmada oferece o filtro de materiais do evento. Cada arquivo conserva a autorização original, inclusive a financeira. Confirmar leitura vale para a revisão exibida e não constitui assinatura. A foto autorizada integra a carteirinha privada e o PDF local. O validador público não recebe a imagem.

Na jornada de faixas, abra a data de uma graduação para consultar a mudança oficial e os certificados associados pela equipe. Um documento revogado deixa de aparecer nessa referência. No Hall pessoal, consulte promoções e reconhecimentos por modalidade. A escola não expõe essas informações a outros alunos.
