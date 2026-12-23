# Currículos, acompanhamento e preparação · GOAL 19C

## Integração com a jornada de estudo no GOAL 20

Os links de faixa abrem a biblioteca filtrada. A permissão efetiva continua sendo a do material em cada consulta. Professores podem indicar trechos com marcações de tempo nas orientações e responder perguntas na prévia do material. Somente a gestão global de conteúdo habilita perguntas e confirmação de leitura. A versão curricular e o histórico técnico são independentes da revisão do material. Favoritos, perguntas, confirmação de leitura e participação coletiva não alteram as avaliações, os exames ou a graduação.

## Montar e publicar

1. No painel de Artes marciais, abra **Treinamento → Currículos → Novo currículo**.
2. Escolha modalidade, graduação oficial, público e turmas. Para usar as mesmas faixas do Kung Fu com trilhas diferentes, crie uma trilha adulta e outra infantil. O público segue a regra etária da biblioteca. Na gestão geral, a seleção de turmas vazia significa todas. O professor com acesso restrito precisa marcar turmas sob sua responsabilidade.
3. Crie módulos, nomeie os itens, escreva orientações e use as setas para ordenar. Vincule uma rotina ou um material publicado da modalidade. Vídeos, PDFs e imagens pertencem ao material original. Para criar uma instrução sem arquivo, use o tipo textual.
4. Marque **Obrigatório** e **Avaliação técnica** de forma independente. Confira a prévia da estrutura. A disponibilidade de arquivos para cada aluno depende da autorização da biblioteca na hora da consulta.
5. Salve o rascunho e publique. Para alterações após a publicação, use **Nova versão**. A versão anterior permanece publicada até a publicação da substituta. **Duplicar** inicia uma série independente. **Despublicar** retira a versão do portal. **Arquivar** preserva a versão para consulta. O painel mantém versões anteriores e o histórico técnico.
6. Em **Conteúdos de treinamento → Acesso e mensalidades**, confira a política e a liberação do portal. Publicar um currículo não altera essa configuração. Os avisos existentes continuam ligados aos materiais.

## Acompanhar

Em **Avaliação técnica**, filtre por modalidade, faixa e turma. Selecione o currículo e procure o aluno, ou escolha **Por técnica** e selecione uma turma e uma técnica. Cada mudança é individual. O botão de salvar indica quantas alterações serão enviadas, inclusive ao alternar filtros. O servidor valida cada registro. Falhas permanecem pendentes com o nome do aluno. Se houver conflito de revisão, confira o histórico atualizado antes de refazer a alteração.

Os resultados são **Não avaliado**, **Em desenvolvimento** e **Domínio confirmado**. O feedback compartilhado fica visível para o aluno e responsáveis acadêmicos autorizados. A observação interna fica no painel. Corrigir um resultado cria outro registro vinculado ao anterior. A versão nova começa sem resultados atribuídos automaticamente. As avaliações anteriores continuam no histórico.

## Preparar um exame

Abra **Preparação para exames**, também acessível por Graduações e Exames. O filtro de proximidade começa em 30 dias ajustáveis. Esse intervalo organiza a consulta e não define requisito escolar. O prazo efetivo vem da faixa cadastrada, com a data civil da escola e o cálculo do GOAL 19B.

Consulte o estudo sob demanda. O denominador contém apenas os itens obrigatórios disponíveis. Uma consulta registra abertura do conteúdo ou confirmação de leitura textual pelo aluno. O tempo do vídeo permanece no registro original por arquivo. O domínio obrigatório considera apenas itens obrigatórios avaliáveis. O percentual técnico da evolução contempla todos os itens avaliáveis da trilha selecionada. Sem itens, a interface não apresenta uma taxa de domínio.

**Liberar para exame** e **Revogar liberação** registram a decisão, autor e data para a matrícula e o evento de graduação atual. Uma mudança de graduação não herda a decisão anterior. A inscrição permanece em **Exames**. O painel mostra vínculos com exames da modalidade a partir da data da graduação atual. Nenhum desses indicadores cria inscrição, cobrança, certificado, conquista ou promoção.

## Autorização e dados

| Operação | Autorização |
|---|---|
| Gerir conteúdo | `martial_arts.content.manage` para gestão integral ou `martial_arts.training.assigned.manage` com instrutor ativo vinculado e todos os destinos em seu escopo |
| Avaliar e consultar histórico técnico | Escopo de treinamento e `martial_arts.graduation.manage` |
| Painel de preparação | Escopo de avaliação e `martial_arts.exams.read` |
| Registrar decisão | Escopo de avaliação e `martial_arts.exams.manage` |
| Consultar no portal | Sessão e vínculo acadêmico revalidados para o aluno selecionado |
| Registrar consulta | Conta do próprio aluno, CSRF válido e item acessível |

Migrations aditivas no domínio Martial Arts.

- **071** mantém a estrutura ordenada em JSON por versão, os eventos de alteração e a consulta por aluno, versão e item. A publicação anterior é retirada na mesma transação. Referências à biblioteca usam IDs e validação por organização. Arquivos permanecem no armazenamento privado.
- **072** estende modelos e avaliações acadêmicas. O critério qualitativo é criado no primeiro registro e fica reservado ao fluxo curricular. As correções usam uma cadeia de registros, preservando matrícula, graduação, versão, resultado e autor. A autorização acadêmica independe da situação financeira da biblioteca.
- **073** mantém decisões de liberação por matrícula e evento, com revisão incremental. Não altera os exames.

As operações administrativas estão em `/admin/martial-arts/{organizationId}/curricula`, com avaliação, histórico, estudo, preparação e liberação em `/assessment`. O portal lê `/portal/curricula/{studentId}` e registra consulta por POST em `/portal/curricula/{studentId}/{plan}/{item}`. Não há endpoint estudantil de avaliação.

Para voltar à versão anterior da aplicação, interrompa novas edições e preserve as tabelas e colunas adicionadas. Antes de trocar o código, valide o tratamento dos modelos reservados e do histórico de correções pelo cliente antigo. Não remova linhas acadêmicas.

## Verificação isolada

Use o cluster de teste provisionado e migrado do projeto. Em cluster vazio, aplique até a 058, execute a verificação de dados privados já existente e só então finalize as migrations. Use imagem de navegador atualizada com as fontes e dependências do workspace.

```bash
bash infra/scripts/compose-local.sh run --rm -T \
  -e CURRICULUM_ONLY=1 -e CURRICULUM_SHOTS=/qa -e MEDIA_STORAGE_ROOT=/tmp/training-media \
  -v "$PWD/docs/screenshots/19c:/qa" \
  portal-browser exec node packages/database/scripts/test-martial-portal-browser.mjs
```

O cenário usa contas sintéticas e o controle de alvo do teste do portal. Nenhum conteúdo é provisionado em desenvolvimento. [Capturas da validação](../screenshots/19c/).

### Documentos, eventos e capítulos

Abra a prévia de um material publicado. Em **Documentos e eventos**, registre o vínculo com a revisão atual. A equipe com gestão de conteúdo pode marcar um documento e configurar a ciência. Para associar evento é preciso também ler e gerenciar eventos. Após nova publicação, confira e salve novamente. O histórico registra as instruções da revisão e não devolve acesso aos arquivos retirados.

Nas orientações, uma linha com MM:SS e título cria um capítulo geral. Use o prefixo [V2] antes do tempo para limitar o capítulo ao segundo vídeo na ordem de exibição. Confira os prefixos ao reordenar vídeos.
