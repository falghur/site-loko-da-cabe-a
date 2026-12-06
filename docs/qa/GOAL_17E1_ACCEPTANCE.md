# GOAL 17E.1 — aceite técnico local

**Status:** concluído tecnicamente. Aprovação visual reservada à usuária.

## Evidências

| Critério | Evidência |
| --- | --- |
| Base visual e dashboard | Telas acadêmicas e financeiras reutilizam a fundação A+, com a identidade Contemporary Tradition, temas claro/escuro e cabeçalhos compartilhados. Dashboard usa indicadores disponíveis no serviço. |
| Telas acadêmicas | Chromium autenticado abriu alunos, ficha, responsáveis, famílias, matrículas, turmas, frequência, modalidades, instrutores, inscrições, importação, aulas experimentais, progressão e exames na organização local. Formulário de aluno e responsável sintéticos retornou HTTP 201/201; vínculo retornou HTTP 200 e confirmou responsável financeiro. |
| Presença e acordos | `martial-plans:browser:test` em Chromium/PostgreSQL `_test` passou com acordos combinados, horários contratados, frequência, presença extra e reposição. As regras contratuais existentes foram preservadas. |
| Financeiro | Na organização local, cobrança e pagamento parcial sintéticos foram validados. O formulário Admin registrou pagamento manual (HTTP 201) e estorno (HTTP 200); saldo e histórico foram conferidos. `_test` cobriu correção, duplicação, cancelamento e estrutura de cobrança de acordo combinado. |
| Graduação e avaliação | A suíte `_test` passou em graduação, exames e avaliações. A resposta sensível não foi registrada. A API local negou o acesso ao modelo de anamnese para a conta usada, sem alteração de grants. |
| Autorização e organização | Conta sintética vinculada com o papel instrutor existente recebeu 403 para alunos, responsáveis, turmas, matrículas e cobranças; leitura de presença atribuída retornou 200. O papel/grants permaneceram inalterados. Selecionar Automotive manteve as APIs escolares em 403; Martial Arts foi restaurada. |
| Responsividade | 30 capturas existentes cobrem dashboard, aluno, frequência, turmas e financeiro em 1440, 768 e 390 px, claro/escuro. As capturas finais do formulário de aluno e detalhe financeiro confirmam 390 px sem overflow e ações utilizáveis. |
| Checks e Docker | TypeScript check e build do Admin passaram após os últimos ajustes. `martial-plans:browser:test` passou. A API `/health/ready` retornou `status=ok`, com Core, Automotive e Martial Arts ativos. `git diff --check` passou antes da atualização final da documentação. O build conserva aviso para chunks acima de 500 kB. |
| Limpeza | Fixtures acadêmicas, guardiões e financeiras da organização de desenvolvimento foram removidas e verificadas. Duas execuções recentes da suíte foram limpas em `platform_core_test` e `martial_arts_test`; consulta confirmou zero resíduos. Uma fixture mais antiga e não relacionada foi preservada. Contadores de rate limit ficaram intocados. Registros operacionais e demo foram preservados. |

## Capturas principais

Diretório: [`screenshots/goal17e1/`](../screenshots/goal17e1/).

- Ficha: `aluno-form-1440-claro.png`, `aluno-form-390-claro.png`, `aluno-form-390-escuro.png`.
- Financeiro: `financeiro-detalhe-1440-claro.png`, `financeiro-detalhe-390-claro.png`, `financeiro-detalhe-390-escuro.png`.

## Limites registrados

- O serviço não fornece feed de atividade recente; a interface preserva apenas os indicadores disponíveis, sem métricas inventadas.
- Importação e campanhas foram verificadas quanto ao carregamento e acesso; não foram submetidos lotes ou campanhas locais durante este aceite.
- A revisão visual final depende da usuária. Nenhum pagamento online, notificação externa, regra financeira, permissão ou migration foi introduzido.

O registro de execução e demais detalhes está em [`PROJECT_STATUS.md`](../PROJECT_STATUS.md#goal-17e1--concluído-tecnicamente-aprovação-visual-pendente).
