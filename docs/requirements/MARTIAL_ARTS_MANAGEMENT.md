# Martial Arts — estado da gestão escolar

## Painel integrado

A [matriz administrativa](../SHEN_ADMIN.md) substitui os caminhos de navegação das seções históricas abaixo. Por padrão, a escola mostra apenas destinos autorizados. Alunos reúne fichas, solicitações de cadastro e interessados. A importação fica na lista. Para agendar aula experimental, informe turma ativa e o início de uma aula válida. Comparecimento e conversão continuam sendo ações distintas. Turmas agrupa os horários de cada turma e permite abrir matrículas, presenças e acompanhamento técnico.

Treinamento preserva modalidade e faixa entre Currículos, Conteúdos e Rotinas marciais. Configurações reúne Equipe, Modalidades e graduações. A ficha concentra o acesso ao histórico do aluno. Em Eventos, use Exames e Recebimentos. Registre o recebimento somente após confirmação, sem emitir ou enviar documentos. As referências anteriores a emissão pertencem ao histórico do sistema.

Em Presenças, configure a chamada automática e os minutos anteriores ao início e posteriores ao fim. A ativação vale para novas aulas. Confira exceções da agenda, sessões remarcadas, justificativas e correções na própria central. A marcação manual continua disponível. O código fixo pode ser compartilhado e exige conferência da equipe em caso de dúvida.

## Operação escolar no GOAL 20

- Em **Presenças**, use Hoje, selecione a sessão e confira os alunos previstos. O mapa agrupa as chamadas do período. Reposições dão crédito na obrigação original e têm contagem operacional própria. Evite somar esses totais. Selecione a turma para conferir as ausências efetivamente marcadas sem reposição e ajustar o limite. Uma chamada em branco não cria falta.
- Para **Feriado ou recesso**, selecione a turma e confira datas e horários antes de confirmar. A operação é atômica por turma e aceita até 100 ocorrências futuras. Se já existir uma sessão, use o fluxo de exceção individual para revisá-la. Não altere a grade semanal histórica.
- Em **Aulas experimentais**, o detalhe exibe os operadores por ação, a situação do questionário e o contato manual. A conversão exige permissões de atendimento, alunos, responsáveis e matrículas. Confira o vínculo da turma e monte o acordo após a conversão.
- Em **Conquistas**, crie um desafio com período, fonte oficial e número de pessoas. Cada aluno conta uma vez. Não há premiação, promoção ou ranking automático.
- Em **Dados da escola**, abra o editor, selecione o tipo, texto e mídia autorizada. Salve um rascunho e confira a prévia. Publicar exige aprovação explícita. Um rascunho posterior mantém a versão publicada. Confira o período antes de compartilhar uma campanha. Alterar um plano invalida a aprovação editorial daquele preço.
- Em **Eventos**, mantenha a seleção explícita de divulgação. O aluno pode baixar o arquivo de calendário. O site público não recebe listas de participantes.

Consulte [financeiro](MARTIAL_ARTS_FINANCE.md), [comunicação](MARTIAL_ARTS_COMMUNICATION.md) e [homologação](../GOAL_20_RELATORIO.md).

## Treinamento → Currículos · GOAL 19C

Monte módulos com os materiais e rotinas já publicados, escolha público, faixa e turmas, confira a prévia e publique. Use **Nova versão** para revisar uma trilha preservando avaliações anteriores. Acompanhe o aluno em **Avaliação técnica**, individualmente ou por turma e técnica. Em **Preparação para exames**, verifique os três indicadores e registre a decisão do professor. O cadastro de participantes continua em **Exames**.

Consulte [fluxos, permissões e instruções de teste](MARTIAL_ARTS_CURRICULUM.md).

## Visão geral e gráficos financeiros

Em **Início**, filtre as matrículas por situação. Selecione o período da frequência e alterne entre todas as marcações e as presenças, que incluem atrasos. O cartão operacional de sete dias permanece fixo para comparação.

Abra **Financeiro → Gráficos financeiros** ou **Relatórios**. Selecione as datas e o tipo de cobrança. A composição alterna entre recebimentos por origem e saldos em aberto. As datas limitam os pagamentos recebidos, excluindo estornos. O tipo de cobrança vale também para os saldos e cancelamentos. Os saldos refletem o que continua aberto hoje. A data final separa os vencimentos anteriores dos demais.

Em **Evolução financeira**, escolha o valor recebido ou a quantidade de pagamentos. O modo automático usa dias para intervalos de até 32 datas e meses para períodos maiores. O agrupamento por dia fica disponível para intervalos de até 90 dias entre início e fim. Períodos superiores a cinco anos usam anos. **Ver valores** mostra os números do gráfico em texto.

## Graduações oficiais da Shen Zhen Tao · GOAL 19B

Em **Acadêmico → Graduações**, selecione a modalidade para consultar o catálogo. A tabela indica os meses de permanência na faixa indicada antes de atingir o prazo para avaliação.

| Ordem | Krav Maga Bukan | Meses | Kung Fu · Shen Zhen Tao | Meses |
|---|---|---:|---|---:|
| 1 | Branca | 6 | Branca | 6 |
| 2 | Amarela | 6 | Azul | 6 |
| 3 | Laranja | 12 | Amarela | 6 |
| 4 | Verde | 24 | Laranja | 6 |
| 5 | Azul | 24 | Verde | 18 |
| 6 | Marrom | 36 | Vermelha I | 12 |
| 7 | Preta | — | Vermelha II | 24 |
| 8 | — | — | Preta | — |

Adultos e crianças do Kung Fu usam o mesmo registro de modalidade. A preta encerra cada sequência sem prazo definido. O campo opcional `dan_number` fica vazio até a escola definir os Dans.

### Operação local

Confirme que `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` identifica a escola autorizada com as duas modalidades fixas. Após validar a migration 067 em banco isolado, execute na raiz do projeto.

```bash
bash infra/scripts/compose-local.sh run --rm -T db-tools --filter @platform/database migrate martial-arts
bash infra/scripts/compose-local.sh run --rm -T db-tools --filter @platform/database provision:belts
```

O comando reconcilia por modalidade e nome completo, aceitando diferenças de caixa, espaços e o prefixo “faixa”. Preserva o identificador, o nome, a cor existente e os prazos válidos já configurados. Ao adotar um nível, ajusta a ordem de exibição para alinhar os seletores existentes. Reexecutar mantém os prazos. A lista `review` retorna os IDs de níveis e modalidades sem correspondência. Níveis demonstrativos e históricos continuam vinculados aos registros originais. Duplicidades, níveis inativos equivalentes e prazos incompatíveis interrompem a transação. Confira os IDs antes de decidir qualquer correção com a escola. Nenhuma matrícula é reclassificada.

Somente usuários com `martial_arts.graduation.manage` podem salvar prazos de faixas intermediárias em **Alterar prazo**. A alteração vale também para as previsões atuais. A API exige a revisão vigente e registra o ator, a faixa, a revisão e os meses anterior e novo em `student_events`. A sequência protegida impede criação, exclusão, desativação e reordenação. Outras escolas continuam com catálogo configurável.

Use **Filtros de acompanhamento** por modalidade, turma, faixa ou situação. **Ver alunos com prazo atingido** filtra matrículas ativas antes da paginação. **Abrir exames** leva ao fluxo existente para quem tem acesso. Confirme os resultados e registre a promoção individual ou coletiva explicitamente. O prazo é apenas informativo. O filtro `tenure` de `GET /admin/martial-arts/{organizationId}/progressions` aceita `training`, `ready`, `maximum`, `missing` e `review`. O último identifica um registro fora da sequência oficial.

Este documento descreve a implementação local atual e suas condições operacionais. Não representa aprovação de conteúdo oficial, política de retenção, configuração operacional de uma escola ou liberação para produção.

O portal de alunos e responsáveis tem requisitos e procedimento operacional próprios em [MARTIAL_ARTS_PORTAL.md](MARTIAL_ARTS_PORTAL.md). Ele usa contas centrais e vínculos escolares confirmados; não envia convites por e-mail.

## Vídeos e divulgação automotiva — GOAL 14B

A navegação administrativa inclui **Vídeos** e **Divulgação automotiva**. A biblioteca Martial Arts usa o processamento de mídia compartilhado, mas mantém arquivos em storage próprio e registros no banco `martial_arts`; permissões continuam ligadas à organização escolar. Envie somente material próprio ou autorizado. Links aceitos do YouTube/Instagram são referências externas: não são baixados nem carregados automaticamente.

A promoção para Guara Motors é opcional e começa desativada. Para exibi-la no site, configure o texto, a URL de destino e um vídeo da própria organização em estado pronto, publicado e autorizado. A seção não acessa alunos, responsáveis ou dados escolares. Logos e vídeos institucionais aprovados continuam pendentes; consulte [`ASSET_SOURCES.md`](../ASSET_SOURCES.md) antes de habilitar publicação real.

## Galeria pública de vídeos — GOAL 14B.2

`/videos/` reúne mídias prontas, publicadas e autorizadas nas categorias Depoimentos, Krav Maga Bukan, Shen Zhen Tao, Eventos e Institucional. A categoria é uma classificação editorial do vídeo, não cria nem altera modalidades ou eventos. Vídeos podem aparecer sem associação contextual; vínculos institucionais existentes continuam geridos na seção de divulgação. No painel, categoria, ordem, destaque, visibilidade na galeria e inclusão na página inicial são campos independentes. A homepage mostra até três itens e remove da seleção o vídeo já usado pela promoção institucional. `martial-arts/035_video_gallery.sql` adiciona esses metadados e preserva na home os vídeos que já estavam publicados.

## Modalidades operacionais fixas — GOAL 15A

Na organização local Martial Arts Smoke, as únicas modalidades operacionais são **Krav Maga Bukan** (`krav-maga-bukan`) e **Shen Zhen Tao** (`shen-zhen-tao`). O provisionador `pnpm --filter @platform/database provision:martial-modalities <organization-uuid>` usa esses slugs como identificadores estáveis e pode ser repetido sem duplicar registros. O conjunto fixo é armazenado por organização; cadastros sem essa política mantêm o suporte genérico a múltiplas modalidades.

Para a organização fixa, o Admin não oferece **Adicionar** nem exclusão. A API e o PostgreSQL rejeitam modalidades adicionais, renomear/desativar as oficiais, reativar/publicar uma modalidade histórica e criar novos vínculos operacionais com ela. Nome e slug oficiais são imutáveis; descrição, história, benefícios, foto autorizada, ordem e publicação continuam editáveis. Referências de turma existentes não podem ser transferidas para outra modalidade. Matrículas, turmas, presenças, graduações, exames, instrutores, planos, produtos, solicitações e cobranças históricas permanecem acessíveis segundo as permissões administrativas. Estudantes ainda podem ter matrículas independentes nas duas modalidades.

A modalidade local **Teste** tinha dependências antes do provisionamento: 2 turmas, 1 sessão, 1 presença, 1 matrícula, 1 solicitação experimental, 1 vínculo de instrutor, 1 nível, 1 estado e 1 evento de graduação, 1 exame, 1 produto relacionado e 1 foto publicada associada. Não havia vínculo direto a plano financeiro. O aluno da matrícula tinha 2 cobranças e 1 pagamento, que o modelo atual relaciona ao aluno, não à modalidade. Por isso, “Teste” foi mantida inativa e não publicada; seus registros, IDs e relações não foram apagados ou transferidos. Os horários antigos deixam de aparecer no site, e produtos relacionados apenas a uma modalidade histórica ficam fora da vitrine pública.

**Decisões pendentes da proprietária:** definir se algum registro histórico será manualmente classificado em Krav Maga Bukan ou Shen Zhen Tao; confirmar se a foto de “Teste” pode ser reutilizada; fornecer descrições e fotos oficiais. O financeiro não atribui cobranças diretamente a uma modalidade. Graduações permanecem configuráveis e nenhuma sequência ou requisito foi inventado. O smoke manual do GOAL 14B.2 continua pendente.

## Importação em lote de alunos — GOAL 15A.1

Em **Alunos**, use **Importar alunos** para revisar um lote antes de gravá-lo. São aceitos `.xlsx` e CSV UTF-8; arquivos `.xls` antigos não são aceitos. Para CSV, inclua a primeira linha de cabeçalhos. Os limites são 10 MB, 5.000 linhas, 100 colunas, 30 abas e 200.000 células. Uma aba é importada por lote; escolha a aba, a linha do cabeçalho e o intervalo de dados. O modelo CSV opcional contém somente exemplo fictício.

O arquivo é lido no navegador. Escolha quais colunas correspondem aos campos conhecidos e revise as sugestões, valores e associações. Só as linhas marcadas e os campos mapeados são enviados à API em lotes pequenos; colunas privadas não mapeadas, abas não escolhidas e linhas desmarcadas não são enviadas. O navegador pode guardar um **mapeamento** (nomes de colunas e aliases) por organização; ele não guarda as linhas nem valores da planilha.

A prévia indica campos inválidos e possíveis duplicidades. Alunos não são mesclados automaticamente: revise cada candidato e escolha ignorar, criar após confirmação explícita ou atualizar um registro selecionado. Atualizações são limitadas a campos de perfil escolhidos e exigem que a versão não tenha mudado. Responsáveis e matrículas existentes não são substituídos nessa operação. Associações novas usam modalidades, turmas, graduações e planos já cadastrados e disponíveis ao operador. Matrícula e graduação histórica precisam de datas; a graduação é registrada como histórico inicial, sem criar exame. Atribuir um plano preserva o valor acordado e não emite cobranças.

Cada linha recebe estado e mensagem de resultado; após falha parcial, a nova tentativa inclui somente as linhas pendentes e mantém o mesmo lote para não repetir operações concluídas. O histórico de importação mostra o operador e o resumo do lote, sem guardar dados das linhas ou cópia da planilha. A operação não cria conta de aluno, senha, e-mail, cobrança, pagamento, presença ou exame.

As operações em lote da tabela de alunos oferecem prévia e confirmação para associar modalidade, turma, plano ou exportar campos selecionados. Restrições existentes, como capacidade da turma e permissões para dados associados, são revalidadas no servidor. Exportações neutralizam conteúdo que planilhas poderiam interpretar como fórmula e ficam auditadas. Migration aditiva `martial-arts/038_student_import_operations.sql` fornece endereço/identificador externo e auditoria das operações.

## Inscrição controlada de alunos — GOAL 15A.2

Em **Alunos**, abra **Inscrições** para criar uma campanha e copie o link ou QR code exibido uma única vez. Campanhas aceitam prazo de validade e número máximo de solicitações; podem ser encerradas ou ter o link revogado. Uma rotação gera novo link e invalida o anterior. O link usa token aleatório no fragmento de `/inscricao/`; somente o digest fica no banco. Não compartilhe links depois de encerrá-los ou revogá-los.

O formulário público não exige conta e não informa se a campanha, solicitação ou estudante existe. Ele aceita somente as modalidades oficiais ativas. Menores precisam informar responsável; idade, campos, origem, duplicação do envio, limite da campanha e tentativas por contato são conferidos no servidor. A aprovação não acontece no envio.

Na fila, revise os dados, corrija erros, confira possíveis duplicidades e registre a verificação de identidade antes de aprovar. Aprovação individual ou em lote cria um novo cadastro de aluno sem matrícula, vínculo de responsável, graduação, plano, cobrança ou conta. Se a busca encontrar uma pessoa já cadastrada, associe-a somente após conferência explícita. A solicitação aprovada fica preservada para histórico. Rejeitar não cria cadastro. As ações registram o usuário responsável na auditoria.

Use **Anonimizar solicitações** somente quando houver uma decisão de retenção aprovada. Informe uma data de corte não futura e revise a prévia antes de confirmar: a operação remove dados pessoais e declarações de modalidade/graduação de solicitações rejeitadas e de solicitações pendentes cujas campanhas expiraram; solicitações aprovadas e eventos de auditoria são preservados. A operação é manual, em lotes limitados, e não escolhe prazo nem executa limpeza periódica automaticamente. A escola ainda precisa definir aviso de privacidade, prazo e responsáveis antes de coletar informações de pessoas reais.

As migrations aditivas `martial-arts/039_student_registration.sql` e `040_student_registration_retention.sql` guardam campanhas, solicitações, verificação, auditoria e operação de anonimização. O envio de uma campanha não cria matrícula, contrato ou cobrança. O portal de aluno é descrito no documento próprio.

## Fonte de dados e acesso

- Conteúdo escolar e operações ficam no banco `martial_arts`; identidades, organizações, memberships e permissões ficam em `platform_core`.
- O site Astro lê somente a organização configurada em `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID`. Chamadas públicas não aceitam seleção de organização pelo visitante.
- Conteúdo institucional, modalidades, professores, horários e galeria só aparecem depois de publicação explícita. Alunos, responsáveis, matrículas, presenças, graduações, exames, consultas e financeiro são APIs administrativas privadas.
- As permissões são verificadas pela API em cada operação. Templates `martial_arts_owner`, `martial_arts_staff`, `martial_arts_instructor` e `martial_arts_finance` são criados explicitamente pelo CLI; não são atribuídos automaticamente a usuários existentes.

## Implementado

- Configuração escolar com revisão e publicação; modalidades e professores com campos públicos/privados, ordenação, associação disciplinar e vínculo opcional a usuário ativo da organização.
- Galeria com upload JPEG/PNG/WebP, variantes WebP, texto alternativo, ordem, revisão e publicação. Fotos de modalidade/professor só podem apontar para mídia publicada da mesma organização; ocultar a mídia remove a referência do DTO público.
- Alunos e responsáveis privados, vínculos com relação e autorização de contato, edição com revisão e busca de aluno.
- Turmas com horários semanais, instrutores, capacidade e alertas de conflito; matrículas por modalidade com várias turmas e histórico de troca.
- Sessões reais de aula, estados de presença, histórico individual e por turma, controle de revisão e consulta de sessão limitada. Cancelamento, remarcação e substituição são vinculados ao horário semanal com snapshot da ocorrência; exceções de turmas públicas aparecem no site. A consulta de instrutor restringe às turmas associadas ao cadastro ligado à conta.
- Níveis configuráveis por modalidade, graduação inicial, promoção/correção humana, histórico e eventos de exame com participantes/resultados. Uma promoção pode referenciar somente exame aprovado do mesmo aluno e modalidade; o vínculo usa FKs compostas.
- Planos, atribuições, geração recorrente idempotente, cobrança manual/avulsa, descontos justificados, pagamentos parciais e estornos manuais, cancelamento e relatório operacional.
- Grupos familiares financeiros por organização, independentes de responsáveis/guarda legal; membros podem participar de no máximo um grupo. A regra é opcional e desativada por padrão. Administradores com `martial_arts.charges.manage` e `martial_arts.students.manage` podem associar até 20 alunos e configurar desconto percentual, mínimo de elegíveis e aplicação a todos ou somente integrantes adicionais. No segundo modo, um integrante principal explícito paga integralmente.
- A elegibilidade de um período exige aluno com status ativo e ao menos um plano recorrente ativo cuja vigência e intervalo incluam aquele mês. Cada pessoa conta uma vez no mínimo; a regra é aplicada por cobrança recorrente gerada, não a cobranças já emitidas ou avulsas. A tela Financeiro mostra a configuração e uma prévia calculada pela API.
- Descontos são percentuais inteiros de 0 a 100 sobre centavos. Arredondamento é para o centavo mais próximo, com empate para cima: `(valor_centavos × percentual + 50) / 100`, usando inteiros. Desconto individual manual com justificativa prevalece sobre o familiar; não há composição. Mudanças de regra/eligibilidade afetam somente novas cobranças. A cobrança armazena origem e snapshot da regra, percentual, revisão, grupo, período, base e elegibilidade usados na emissão.
- O preview e a administração são privados. Leitura exige `martial_arts.charges.read` e `martial_arts.students.read`; alterações exigem `martial_arts.charges.manage` e `martial_arts.students.manage`. A API verifica ambos no servidor, escopa por organização, protege revisão concorrente e registra criação/alterações e mudança de membros em `finance_events`. Nenhuma permissão é concedida automaticamente.
- Formulário experimental público com organização fixada no servidor, validação, idempotência, limite de envio e honeypot; painel pode revisar, contatar, agendar, registrar resultado e converter explicitamente em aluno/matrícula.
- Dashboard operacional e resumo financeiro separados por permissão.

## Limites conhecidos

- A implementação local do GOAL foi concluída e validada; aguarda aceite do proprietário. Integrações PostgreSQL cobrem os serviços por domínio; Chromium validou rotas públicas em 375, 768, 1024 e 1440 px no estado não configurado e percorreu os principais fluxos escolares, financeiros, de frequência, exames e galeria com sessão administrativa e fixtures `_test`. O usuário instrutor foi validado com acesso limitado às sessões da turma atribuída, marcação de presença permitida e demais leituras e mutações de gestão exercitadas negadas por RBAC.
- A tela permite criar e editar sessões/exceções com revisão e vínculo ao horário semanal. Chromium confirmou a edição de uma sessão para cancelamento e a propagação ao SSR público. Revisar os demais fluxos de edição de cadastros em browser antes do aceite final.
- Os recebíveis financeiros são a posição atual; `asOf` limita a classificação de vencidos, não produz fotografia contábil histórica. Isso não é um sistema contábil/fiscal.
- Sessões recorrentes são horários públicos; presenças só existem após abertura explícita de sessão realizada. Não há job de geração de sessões/cobranças.
- Dados de horários são consultados pelo Astro a cada requisição (`Cache-Control: no-store`); exceções estão limitadas aos próximos 90 dias, 200 registros e turmas ativas/publicadas. Observações internas não são expostas.
- Não há pagamentos online, CRM, integração Meta, ou publicação automática de fotos de estudantes.

## Privacidade, retenção e decisões de negócio

Alunos e responsáveis, inclusive menores, são dados operacionais privados no banco `martial_arts`. Acesso é restrito por organização e permissões; registros não são retornados pelo DTO público. Fotos de aluno não são automaticamente publicadas. Eventos administrativos mantêm histórico; arquivar ou encerrar não elimina dados pessoais.

Antes do uso com pessoas reais, a escola deve aprovar finalidade e texto de privacidade, canais de atendimento, responsáveis autorizados, prazo de retenção, procedimento e autorização para correção/exportação/exclusão, além do tratamento de imagem de menores. A implementação técnica não declara conformidade legal.

Para apagar dados quando autorizado, um operador deve identificar os registros relacionados, confirmar obrigações e dependências operacionais, aplicar procedimento revisado e preservar auditoria permitida. Não existe comando de exclusão em massa ou retenção automática implementados neste GOAL.

Grupos familiares guardam associações financeiras de IDs de alunos, sem afirmar parentesco ou guarda legal. Snapshot de descontos fica na cobrança para preservar o histórico financeiro. Remover um aluno de um grupo altera somente elegibilidade futura; não altera cobranças emitidas. Retenção, correção ou exclusão dos dados de alunos e respectivas associações dependem da política da escola; arquivar não equivale a apagar.

## Provisionamento local

Valide migrations no banco isolado `_test` antes de executar `db-tools` nos bancos locais. O procedimento de criação explícita de organização, papel e conta está em [README — Martial Arts e Adminer local](../../README.md#martial-arts-e-adminer-local). Não há credenciais padrão. `school-role` agora adiciona idempotentemente ao papel as permissões faltantes do template e preserva atribuições extras. Papéis são globais: revise todas as memberships ativas antes de ampliar um papel. O template de instrutor não recebe permissões da loja; papéis customizados exigem atribuição explícita e revisão de alcance.

## Validação e capturas desta execução

- Migrations Martial Arts 012 (vínculo exame→promoção) e 013 (snapshot e unicidade de exceção semanal) foram aplicadas primeiro nos bancos isolados `_test`, e depois verificadas no banco local pelo CLI versionado.
- Os dez roteiros `test-school-*.mjs` passaram em PostgreSQL `_test`, executados sequencialmente. Suíte unitária/workspace e builds completos estão registrados em `docs/PROJECT_STATUS.md`.
- Chromium visitou sete rotas públicas em quatro larguras (28 combinações), verificou estado não configurado, noindex, foco e overflow. Capturas de homepage, horários e contato estão em `../screenshots/goal10/`; foram inspecionadas.
- O roteiro público não simula organização configurada nem conteúdo escolar. A matriz de negação do instrutor cobre as rotas administrativas exercitadas por domínio; a autorização final continua a ser aplicada pela API. Políticas de retenção e avisos de privacidade dependem de definição da escola antes da publicação de dados reais.
- GOAL 11.1: migrations 014/015 foram aplicadas em `martial_arts_test` antes do banco local. `test-school-family-discounts.mjs`, `test-school-finance.mjs` e `test-school-finance-concurrency.mjs` passaram. Chromium autenticado criou o grupo, conferiu prévia e percorreu cobranças/pagamentos; o papel instrutor foi negado em leitura e escrita dos grupos. Capturas revisadas em `../screenshots/goal11_1/family-validated/`.

## Ajustes do smoke no painel e contato

- Em **Configurações**, o nome da escola e o fuso horário são obrigatórios. A grade de atendimento usa dia da semana, abertura e fechamento, aceita múltiplos períodos e valida sobreposição. Horários anteriores em texto são preservados até a troca explícita para a grade.
- Alunos, turmas, exames, modalidades e professores usam tabelas, assim como as principais listas operacionais. Formulários que ficavam em acordeões agora abrem por ações explícitas.
- A migration `016_school_whatsapp_message.sql` permite personalizar a mensagem inicial do WhatsApp no site. Ela é opcional e acompanha os dados públicos da escola após a publicação. O botão de WhatsApp abre uma conversa; o formulário de aula experimental registra a solicitação no painel.


Telefones podem ser preenchidos com DDD e número, com ou sem pontuação e código do país. O servidor normaliza números nacionais com `+55`. A ponte da solicitação de aula experimental usa `MARTIAL_ARTS_APP_ORIGIN` na API e no site. Em modalidades e professores, o campo de foto lista as imagens publicadas na galeria.

## Loja

Consulte o [guia da loja](MARTIAL_ARTS_STORE.md) para catálogo, categorias, associação de produtos por modalidade, estoque, pedidos e vendas. Pedidos de retirada não requerem conta de aluno; as compras vinculadas a alunos aparecem no financeiro como compras na loja.

As configurações permitem vários links sociais nomeados (migration aditiva `martial-arts/026_school_social_links.sql`). Valores financeiros são apresentados em reais no painel e convertidos para centavos apenas no contrato/persistência; filtros financeiros consultam situação e nome/descrição. Estornos são registros internos, não uma devolução por gateway.

## Financeiro e planos

A lista do Financeiro mostra a cobrança, o responsável pagador quando registrado na venda, o período, os valores original, descontado, final, pago e pendente, e as datas de emissão e vencimento. Os filtros combinados são aplicados no servidor. O atraso usa o dia em São Paulo e só se aplica a cobranças em aberto. Atribuir plano ou emitir cobrança avulsa usa um seletor pesquisável de alunos.

Corrigir uma cobrança exige justificativa e revisão atual. Qualquer pagamento no histórico, inclusive estornado, impede reescrever a cobrança. Valores de descontos familiares registrados são preservados. Corrigir o período de uma mensalidade exige que o novo mês siga a vigência e o intervalo acordados. Solicitações para períodos anteriores continuam retornando a mesma cobrança, preservando a emissão idempotente. O período associado a desconto familiar registrado fica preservado. A duplicação abre uma cobrança avulsa para revisão e exige confirmação. Mensalidades recorrentes são emitidas pelo plano atribuído. Compras de loja nascem da venda original e passam pelo fluxo de vendas para correção ou cancelamento. Cancelamentos comuns pedem motivo, preservam histórico e exigem estorno prévio dos pagamentos ativos.

Planos podem ser consultados, editados, duplicados, ativados, desativados e arquivados. O plano com atribuição fica no histórico. Excluir um plano sem atribuição exige confirmação. O arquivamento impede novas atribuições. As anteriores conservam o preço e intervalo acordados, e cobranças emitidas permanecem vinculadas a essas condições.

### Planos configuráveis — GOAL 15B.2.1A

Cada plano tem nome, descrição, público-alvo (adultos, crianças/adolescentes ou ambos), preço em BRL, intervalo e situação. O plano pode incluir uma ou mais modalidades e registra a quantidade semanal de aulas de cada uma. A soma não define o preço: um plano combinado guarda um único preço comercial independente. Não há fórmula permanente de adicional entre modalidades.

Um rascunho não aceita novas matrículas. Um plano ativo também pode ficar indisponível para novos vínculos. A atribuição valida no servidor a disponibilidade, a organização e o público: adulto significa 18 anos ou mais; crianças/adolescentes significa menos de 18. O público inicial de um plano criado pelo Admin é adulto. Para oferecer o mesmo plano a crianças, selecione explicitamente **Ambos**; não use preços adultos para crianças sem aprovação.

Na lista de planos, filtre individuais ou combinados, público e situação. O resumo mostra modalidades e aulas semanais. Para combinar modalidades, marque cada uma e informe seu limite separadamente. Planos combinados duplicados ou criados sem confirmação começam como rascunho e indisponíveis. Editar o preço do catálogo não altera o valor acordado em atribuições existentes, cobranças emitidas, pagamentos, estornos ou descontos familiares. O fluxo não reatribui alunos nem gera cobranças.

Planos antigos são preservados. A migration aditiva `martial-arts/041_membership_plan_configuration.sql` mantém vínculos cujo limite semanal não existia como não definido, em vez de inventar uma quantidade; planos anteriores com valor ativo continuam disponíveis até alteração administrativa. A exclusão continua bloqueada quando há histórico de atribuição.

Para provisionar as sete ofertas iniciais da organização local, configure em `.env` o mesmo `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` usado pelo site e pela API e execute:

```bash
bash infra/scripts/compose-local.sh --profile tools run --rm db-tools --filter @platform/database provision:martial-plans
```

O provisionador exige a migration 041, configuração escolar, modalidades oficiais e usuário ativo com `martial_arts.plans.manage`. É idempotente e preserva qualquer plano com sua chave de provisionamento já registrada, inclusive preço ou limites editados pelo Admin. A execução seleciona um operador autorizado para registrar a auditoria. As ofertas infantis e combinações adicionais não são criadas sem preço aprovado. Detalhes da configuração local e validação ficam em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15b21a--planos-e-preços-de-mensalidade-configuráveis).

### Acordos de matrícula e horários contratados — GOAL 15B.2.1B

Em **Matrículas**, **Novo contrato** associa um aluno a um plano comercial disponível. Informe início hoje ou futuro, vencimento e preço acordado. Se o preço divergir do catálogo, a API exige uma justificativa. Um plano combinado cria um único acordo financeiro e uma matrícula acadêmica independente por modalidade, mantendo progressão e histórico separados.

Para cada modalidade, selecione exatamente a quantidade semanal definida pelo plano, dentre horários de turmas ativos e configurados. Dias e horários vêm do cadastro escolar: não há grade presumida nem horário criado automaticamente. O servidor valida público/idade, modalidade, capacidade, revisão da turma, conflito entre horários, vigência e limites semanais. Pode-se vincular uma matrícula existente ou solicitar explicitamente a criação de uma nova.

Os horários e os nomes das modalidades ficam gravados como snapshots do acordo. Alterar o plano ou a turma depois não reescreve a grade contratada. Uma troca de plano exige data efetiva e escolha do acordo anterior a substituir; a matrícula anterior encerra no dia anterior. Preços acordados, cobranças emitidas, pagamentos, estornos e descontos familiares anteriores são preservados. A geração idempotente continua usando o serviço Financeiro existente; um plano combinado produz uma única cobrança mensal e o desconto familiar conta o aluno uma vez.

Chamadas regulares contam para uma obrigação somente quando a aula corresponde a um horário contratado dentro da vigência. Sessões canceladas, futuras, sem chamada e aulas sem contrato não criam ausência. Aula extra não altera o percentual. Uma reposição pode quitar uma falta anterior uma única vez e o histórico da turma a contabiliza na sessão original. Registrar presença extra ou reposição exige `martial_arts.attendance.manage`; chamadas regulares mantêm a autorização existente de instrutor atribuído. Matrículas legadas sem horários contratados continuam seguindo as regras anteriores; o sistema não deduz contratos ou faltas passadas.

### Seleção em campanhas e planilhas — GOAL 15B.2.1C

O formulário de campanha permite informar um plano disponível e os horários semanais desejados; esse preenchimento é opcional. O servidor valida público, modalidades, revisões e horários e guarda uma cópia dos termos solicitados. Na revisão individual, a escola confirma vigência, vencimento, preço e horários. Mudanças de plano ou preço desde a solicitação exigem confirmação explícita. A aprovação usa o serviço de acordos, após revisão de identidade e duplicidades; não gera cobranças operacionais.

Na importação, os campos opcionais **Plano de matrícula existente**, **Aulas semanais contratadas** e **Dias e horários contratados** usam configurações existentes. Separe horários por ponto e vírgula e use nome da turma, número do dia (domingo 0 a sábado 6) e hora inicial. Confira o resultado na prévia: nomes desconhecidos ou ambíguos exigem escolha manual. A linha contratual exige as modalidades correspondentes, data, vencimento e preço; preço especial exige justificativa. A atualização de aluno existente não substitui contratos automaticamente. Colunas e associações legadas continuam disponíveis.

A migration aditiva `martial-arts/043_membership_agreements_and_attendance.sql` guarda modalidade, matrícula e horário acordados e estende a chamada com tipo de crédito e referência à sessão original. O seed gera snapshots somente para novos acordos; uma nova execução não reatribui alunos demo existentes. Migração, regras financeiras e limites de compatibilidade estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15b21b--acordos-horários-contratados-e-frequência).

## Graduações e exames

A página de graduações lista matrículas ativas com e sem nível registrado. Contagens e distribuição mostram a progressão por modalidade. Use os filtros para localizar alunos, turmas, níveis e situações. Abra o histórico para registrar graduação inicial, promoção ou correção. Uma graduação anterior pode ser registrada com a data e a origem nas observações.

No exame, registre o resultado dos participantes antes de abrir **Graduação em lote**. Selecione o nível pretendido de cada aprovado, confira a prévia e confirme. Cada aluno recebe um retorno. A API exige exame aprovado, matrícula ativa, nível da modalidade e revisão vigente. Um exame já registrado para aquele aluno não gera nova promoção.

## Avaliação inicial

O questionário tem versões imutáveis. Em **Dados da escola**, um operador autorizado pode carregar o modelo sugerido e adaptar perguntas, condições, ordenação, aviso e retenção. Cada versão nova requer sua própria aprovação. Em **Aulas experimentais**, uma aula confirmada pode receber link individual de sete dias ou uma avaliação presencial. Gere outro link para revogar o anterior. O token é de uso único e seu hash é o único identificador gravado. O link usa fragmento para evitar o envio do token como parte da URL HTTP. A conversão em aluno mantém a referência pela solicitação original.

As permissões de avaliação são separadas. `assessments.configure` altera o modelo e aprova a política. `assessments.manage` emite e revoga links ou registra uma avaliação presencial. `assessments.review` consulta respostas e registra precauções. `assessments.assigned.read` recebe somente precauções preparadas, dentro de turma atribuída. `assessments.erase` elimina conteúdo fora da retenção e mantém a trilha de eventos. Todas têm prefixo `martial_arts.`. Registrar uma permissão no catálogo não a concede a nenhum papel.

A chave ativa e as chaves de leitura ficam na configuração privada do processo da API. `MARTIAL_ARTS_ASSESSMENT_KEYS` recebe um objeto JSON que associa identificadores a chaves de 32 bytes em base64url. `MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY` indica o identificador usado em novas gravações. Mantenha cópias protegidas das chaves necessárias para recuperar registros e backups, separadas dos backups do banco. A rotação escolhe uma nova chave ativa e mantém temporariamente as anteriores para leitura. A restauração deve preservar o escopo de acesso e reaplicar exclusões vencidas antes de servir o banco restaurado.

Mantenha a coleta pública desabilitada até a escola aprovar perguntas, aviso, base legal, prazo de retenção e responsáveis pelo acesso. A eliminação de dados expirados está disponível para operador autorizado e deve fazer parte da rotina de retenção. O questionário não emite diagnóstico nem atestado de aptidão.

Antes de conceder uma permissão sensível com o provisionador `role-permission`, verifique todos os vínculos do papel. Papéis são globais na plataforma. Use um papel dedicado com os vínculos autorizados para evitar concessões em outra organização. Para instrutores, conceda somente `martial_arts.assessments.assigned.read` quando aprovado e confira a atribuição de turma.

### Biblioteca privada de treinamento — GOAL 15C.1

Em **Biblioteca de treinamento**, operadores com `martial_arts.content.manage` criam categorias e materiais como rascunho, editam texto Markdown seguro, anexos, ordem e público adulto/infantil e definem uma ou mais combinações exatas de modalidade e graduação oficial, com restrição opcional por turma. A prévia administrativa mostra alunos elegíveis atuais para revisar a segmentação. Materiais podem ser publicados, retirados da publicação ou arquivados; filtros por estado e categoria e ordenação ajudam a manter o acervo. O módulo é separado da galeria pública de vídeos.

Imagens são decodificadas e reprocessadas para WebP usando o pipeline local existente; PDFs têm limite de 20 MiB e validação básica de cabeçalho; vídeos MP4 reutilizam processamento, armazenamento e reprodução existentes, marcados como privados. Arquivos permanecem em storage não público com chaves opacas. Nenhuma URL de storage, rota pública ou cache compartilhado é usado. A autorização é verificada em cada solicitação de conteúdo, miniatura, PDF e trecho de vídeo.

A disponibilidade para estudantes começa desligada e só pode ser ativada após salvar a política do GOAL 15C.3. Esta área não altera cobrança, graduação ou regras financeiras.

### Rotinas estruturadas de treinamento — GOAL 15C.2

Em **Rotinas de treino**, operadores com `martial_arts.content.manage` criam e editam rascunhos, configuram título, descrição, público adulto/infantil, modalidade, graduação oficial e turma opcional, além de duração estimada e frequência semanal recomendada. Cada rotina contém etapas ordenadas com nome, instruções, séries/repetições, duração, descanso, supervisão (prática independente, responsável, instrutor ou estudo teórico) e referência opcional a material privado já publicado.

A API valida os alvos e garante que público, modalidade, graduação e restrição de turma de cada material referenciado cubram os da rotina. Rotinas podem ser pré-visualizadas, publicadas, retiradas, arquivadas, reordenadas e duplicadas; a cópia mantém referências existentes sem duplicar mídia e nasce em rascunho. Mudanças concorrentes de rascunho são protegidas por revisão.

A migration aditiva `martial-arts/048_training_routines.sql` grava configuração e sessões de treino com snapshots imutáveis dos exercícios. Exclusão de rotina com histórico é impedida pela relação do banco; use arquivamento. O progresso é autorrelatado e não altera frequência, avaliação do instrutor ou graduação. A disponibilidade no portal segue bloqueada em ambiente operacional até o GOAL 15C.3.

Evidências de compatibilidade e autorização estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15c2--rotinas-estruturadas-de-treinamento).

### Elegibilidade por mensalidade — GOAL 15C.3

**Conteúdos de treinamento** usa a permissão geral `martial_arts.content.manage` para gestão integral. Para limitar um professor, conceda somente `martial_arts.training.assigned.manage` neste domínio de conteúdo. Vincule o usuário ao instrutor ativo, suas modalidades e turmas. O servidor exige que todos os destinos anteriores e novos estejam no escopo desse professor. A permissão geral prevalece quando as duas coexistem.

A primeira imagem anexada serve de capa. O vídeo mantém o armazenamento local privado e a reprodução autenticada por HTTP Range. O professor pode optar por avisar alunos ao publicar. A chave por destinatário e material evita duplicação. O histórico de revisões registra autoria e mudanças de estado.

Débitos confirmados além da carência restringem a modalidade, salvo isenção. A opção de exigir plano e cobranças confirmados controla também o bloqueio quando os dados são insuficientes. Nesse caso, o aluno recebe uma orientação neutra.

Antes de liberar a biblioteca e as rotinas, a escola deve salvar a política financeira: aplicação da restrição e dias de carência (0 a 365). O Admin permite consultar a elegibilidade por aluno/modalidade e registrar ou revogar isenção temporária com período e motivo. Essas operações exigem permissões financeiras; mudanças ficam auditadas. A avaliação usa acordo ligado explicitamente à matrícula, cobranças recorrentes, pagamentos não estornados e fuso da escola. Não cria cobranças, não altera lançamentos financeiros e não infere vínculo financeiro legado. Migration 049 e validação estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15c3--elegibilidade-da-biblioteca-por-mensalidade).

## Avaliações acadêmicas — GOAL 15C.4

Operadores com gestão de graduações acessam Avaliações e evolução. Cada modelo pertence a uma modalidade e define público adulto ou infantil, graduação e turma opcionais. Critérios ordenados usam escalas numéricas inteiras ou opções qualitativas configuradas pelo professor. Modelos podem ser editados ou arquivados.

A avaliação individual registra a graduação atual, data, resultados, feedback compartilhado e notas internas. O formulário salva rascunhos, permite corrigir resultados usando as escalas originais e controla publicação no portal. Publicação, retirada e correção geram eventos com autor e revisão. Cada avaliação guarda snapshot do modelo e da graduação, preservando o histórico quando o modelo muda.

## Conquistas verificadas — GOAL 15D

Operadores com permissão de gestão de graduações configuram conquistas por modalidade, público, ícone, visibilidade e estado. O catálogo de regras permite presença oficial, dias de matrícula ativa, marcos de graduação registrados e número de modalidades ativas. A meta é um inteiro positivo. Reconhecimentos manuais registram aluno, data, mensagem compartilhada e justificativa interna.

Cada concessão guarda uma cópia da definição. Repetições são impedidas pela combinação aluno e conquista. Correções e revogações de reconhecimentos manuais são auditadas. Conquistas automáticas são reavaliadas na leitura do portal: se um registro oficial corrigido deixar de satisfazer a meta, a concessão é revogada com evento; caso volte a satisfazer, é restaurada com novo evento. Alterações da definição não reescrevem a cópia histórica já concedida.

## Eventos escolares — GOAL 15E.1

Em **Eventos**, operadores autorizados definem título, descrição, tipo, início/fim, local, capacidade opcional, período de inscrição, gratuidade ou preço em BRL e restrições por modalidade, graduação, público e turma. Estados disponíveis: rascunho, publicado, cancelado e concluído. A área não substitui exames de graduação.

Inscrições administrativas e solicitações de alunos ou responsáveis autorizados têm estados pendente, confirmada, rejeitada ou cancelada. A API valida elegibilidade e capacidade em transação, impede repetição e só cria cobrança separada da mensalidade após aprovação explícita de evento pago. Cancelar evento não gera estorno automático; use o fluxo financeiro manual e auditado existente. Presença e participação são registradas/corrigidas por operadores e instrutores autorizados, com trilha de auditoria; não há auto confirmação pelo portal.

## Certificados digitais — GOAL 15E.2

Em **Certificados**, operadores com permissão de gestão configuram modelos de participação ou conclusão, texto, carga horária e identificação do instrutor responsável. A instituição e o logo aprovado vêm das configurações existentes. A tela consulta eventos encerrados e alunos com presença e participação oficialmente confirmadas. Conclusão exige evento marcado como concluído. Emissão individual e em lote é auditada e impede mais de um certificado ativo por aluno, evento e tipo. Matrícula, solicitação ou pagamento não substituem a participação registrada; não existe auto emissão nem emissão operacional automática.

Cada emissão congela os dados usados, gera PDF com QR/código único e guarda o arquivo no storage privado. Modelos futuros não alteram documentos anteriores. É possível revogar com motivo e emitir substituto com vínculo auditável. Uma correção de presença ou estado do evento revoga certificados cuja elegibilidade deixou de existir. O nome/título do instrutor aparece como identificação impressa, sem representar assinatura criptográfica. A página pública de verificação informa apenas se o código é válido, revogado ou desconhecido; ela não publica PDF ou dados pessoais e aplica limite de consultas. Detalhes de schema, permissões e validação estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15e2--certificados-digitais-e-verificação-de-autenticidade).

## Estrutura de turmas — GOAL 15E.3

Cadastre uma turma por grupo físico. Em Shen Zhen Tao, os grupos oficiais são **Kung Fu Adulto** e **Kung Fu Infantil**. Em Krav Maga Bukan, o grupo oficial é **Krav Maga**. O cadastro continua aberto a outras turmas quando a escola precisar.

Adicione os horários semanais na mesma turma. Para Kung Fu Adulto, a referência é segunda, quarta e sábado, ainda a confirmar. Para Krav Maga, a referência é terça, quinta e sábado. Os horários exatos e a agenda infantil dependem de configuração da escola.

Na matrícula, selecione um, dois ou três horários conforme o limite semanal do acordo, entre os horários elegíveis da turma. Abra uma única chamada por aula. A lista de presença usa o horário contratado, e aulas extras e reposições seguem os fluxos autorizados existentes. Uma troca permanente usa nova vigência e mantém o preço acordado se o limite semanal continuar igual. Nos planos combinados, mantenha um acordo comercial e matrículas acadêmicas separadas por modalidade.

As turmas com prefixo **DEMO** são cenários sintéticos privados. Preserve seus vínculos e históricos. Confirme o mapeamento de cadastros antigos antes de usar qualquer turma existente como oferta oficial.

A capacidade é opcional. Deixe o campo em branco para permitir matrículas sem limite automático de vagas. Limites informados continuam sendo aplicados. Configure os horários antes de publicar a turma na agenda.

## Divulgação de eventos

A migração aditiva `martial-arts/068_event_publication.sql` mantém a divulgação pública desativada por padrão. O administrador com permissão de gestão pode ativá-la e vincular orientações, até 24 fotos (a primeira como capa) e 12 vídeos públicos da organização. Revise os textos antes de publicar. Desative a divulgação para retirar o conteúdo do site preservando o histórico e as inscrições.

`GET /public/martial-arts/:org/events` fornece os eventos publicados ou concluídos autorizados para o site da escola publicada. Eventos gerais aparecem em ambas as modalidades. Uma turma específica restringe a modalidade. O calendário considera o fuso da escola e o instante final exclusivo. A agenda do portal consulta a mesma base com as regras de acesso do aluno, independentemente da divulgação externa. Inscrições continuam pelo portal.

## Perfis públicos e álbuns

A migração aditiva `069_school_profiles.sql` preserva as graduações gerais existentes. Na edição de professores, `teachingTitle` define a função e `ranks` associa cada graduação ao ID da modalidade ministrada. A biografia comporta o histórico e o campo de qualificações comporta certificações. Os perfis públicos exigem escola publicada e professor ativo e publicado. O conteúdo público inclui apenas vínculos com modalidades ativas e publicadas e IDs de turmas ativas com horários públicos. Dados de contato privados ficam fora do perfil.

Em **Galeria da escola**, edite a foto para escolher a modalidade e o álbum. Use o mesmo nome de álbum para agrupar imagens. A primeira na ordem de exibição é a capa. Um nome vazio deixa a foto avulsa. O filtro da modalidade também considera a foto da própria modalidade e os eventos públicos realizados. Os álbuns de eventos vêm dos vínculos existentes, sem duplicar arquivos. Na página inicial aparecem até três fotos, em ordem de exibição.

Antes de publicar uma foto, confira as autorizações de todas as pessoas retratadas, inclusive responsáveis por menores. A imagem publicada pode aparecer também na galeria e na home. O cadastro de mídia não identifica as pessoas fotografadas. Para retirar uma foto de circulação, desative sua publicação. Vídeos exigem visibilidade pública, processamento concluído, autorização e publicação, além da seleção de exibição correspondente. A biblioteca privada de treinos permanece separada.

### Continuação da operação escolar

Em Aulas experimentais, use **Assumir atendimento** e **Registrar retorno**. O histórico identifica a equipe sem expor respostas de saúde. Filtre solicitações pelo mesmo link de indicação. A busca por nome no Ctrl+K devolve apenas nome e identificador.

Em Dados da escola, escolha a abertura para ordenar ou ocultar blocos opcionais. A abertura publicada de menor ordem é usada na página inicial. Preview e publicação são operações distintas. No conteúdo para professores, selecione primeiro o perfil e depois um evento público. A retirada de visibilidade remove o destaque associado.

Para a foto da carteira, abra a ficha com permissões de dados sensíveis e de responsáveis. Verifique a autorização específica, selecione o responsável autorizado para menores e escolha uma imagem de até 500 KB. Remover ou revogar limpa o conteúdo cifrado e mantém o histórico da operação. Não há exclusão remota de PDFs exportados.

O Hall pessoal mostra as promoções oficiais e conquistas concedidas. Os detalhes de histórico e eventuais correções continuam na jornada. A retrospectiva inclui participações registradas em eventos publicados ou concluídos.

### Eventos e certificados relacionados

Ao atualizar a programação de um evento publicado, marque a opção de avisar os solicitantes no Portal. Para eventos gratuitos futuros, o gestor pode cancelar individualmente uma inscrição confirmada, sem cobrança e sem chamada registrada. O histórico permanece. A operação não cancela o evento nem desfaz transações financeiras. Uma inscrição cancelada perde o vínculo com a lista de materiais do evento.

Em **Certificados**, use **Relacionar graduação** para associar um documento ativo a uma promoção oficial ou remover essa relação. São exigidas leitura e gestão de certificados e gestão de graduações. Confira se o documento realmente corresponde àquela etapa. Eventos de modalidade determinada restringem a seleção à mesma modalidade. A associação é uma referência na jornada e não altera o tipo do certificado, o PDF, sua verificação pública ou a graduação. A substituição de um PDF exige nova conferência do vínculo.
