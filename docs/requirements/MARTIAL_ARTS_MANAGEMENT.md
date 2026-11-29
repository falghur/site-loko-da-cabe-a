# Martial Arts — estado da gestão escolar

Este documento descreve a implementação local atual até o GOAL 11.1. Não representa aprovação de conteúdo oficial, política de retenção, configuração operacional de uma escola ou liberação para produção.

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

Valide migrations no banco isolado `_test` antes de executar `db-tools` nos bancos locais. O procedimento de criação explícita de organização, papel e conta está em [README — Martial Arts e Adminer local](../../README.md#martial-arts-e-adminer-local). Não há credenciais padrão. `school-role` recusa papéis preexistentes cuja lista de permissões diverge do template; para papéis customizados, conceda permissões uma a uma após autorização e revisão do alcance sobre todas as memberships.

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
