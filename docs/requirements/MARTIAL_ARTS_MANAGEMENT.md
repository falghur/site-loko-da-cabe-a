# Martial Arts — estado da gestão escolar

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

As migrations aditivas `martial-arts/039_student_registration.sql` e `040_student_registration_retention.sql` guardam campanhas, solicitações, verificação, auditoria e operação de anonimização. Não há portal/login de aluno, geração de senha, envio de e-mail nem matrícula ou cobrança automática.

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
- Não há portal de estudante/responsável, pagamentos online, CRM, integração Meta, ou publicação automática de fotos de estudantes.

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

## Graduações e exames

A página de graduações lista matrículas ativas com e sem nível registrado. Contagens e distribuição mostram a progressão por modalidade. Use os filtros para localizar alunos, turmas, níveis e situações. Abra o histórico para registrar graduação inicial, promoção ou correção. Uma graduação anterior pode ser registrada com a data e a origem nas observações.

No exame, registre o resultado dos participantes antes de abrir **Graduação em lote**. Selecione o nível pretendido de cada aprovado, confira a prévia e confirme. Cada aluno recebe um retorno. A API exige exame aprovado, matrícula ativa, nível da modalidade e revisão vigente. Um exame já registrado para aquele aluno não gera nova promoção.

## Avaliação inicial

O questionário tem versões imutáveis. Em **Dados da escola**, um operador autorizado pode carregar o modelo sugerido e adaptar perguntas, condições, ordenação, aviso e retenção. Cada versão nova requer sua própria aprovação. Em **Aulas experimentais**, uma aula confirmada pode receber link individual de sete dias ou uma avaliação presencial. Gere outro link para revogar o anterior. O token é de uso único e seu hash é o único identificador gravado. O link usa fragmento para evitar o envio do token como parte da URL HTTP. A conversão em aluno mantém a referência pela solicitação original.

As permissões de avaliação são separadas. `assessments.configure` altera o modelo e aprova a política. `assessments.manage` emite e revoga links ou registra uma avaliação presencial. `assessments.review` consulta respostas e registra precauções. `assessments.assigned.read` recebe somente precauções preparadas, dentro de turma atribuída. `assessments.erase` elimina conteúdo fora da retenção e mantém a trilha de eventos. Todas têm prefixo `martial_arts.`. Registrar uma permissão no catálogo não a concede a nenhum papel.

A chave ativa e as chaves de leitura ficam na configuração privada do processo da API. `MARTIAL_ARTS_ASSESSMENT_KEYS` recebe um objeto JSON que associa identificadores a chaves de 32 bytes em base64url. `MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY` indica o identificador usado em novas gravações. Mantenha cópias protegidas das chaves necessárias para recuperar registros e backups, separadas dos backups do banco. A rotação escolhe uma nova chave ativa e mantém temporariamente as anteriores para leitura. A restauração deve preservar o escopo de acesso e reaplicar exclusões vencidas antes de servir o banco restaurado.

Mantenha a coleta pública desabilitada até a escola aprovar perguntas, aviso, base legal, prazo de retenção e responsáveis pelo acesso. A eliminação de dados expirados está disponível para operador autorizado e deve fazer parte da rotina de retenção. O questionário não emite diagnóstico nem atestado de aptidão.

Antes de conceder uma permissão sensível com o provisionador `role-permission`, verifique todos os vínculos do papel. Papéis são globais na plataforma. Use um papel dedicado com os vínculos autorizados para evitar concessões em outra organização. Para instrutores, conceda somente `martial_arts.assessments.assigned.read` quando aprovado e confira a atribuição de turma.
