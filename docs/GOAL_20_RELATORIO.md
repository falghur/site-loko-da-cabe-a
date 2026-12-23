# GOAL 20 · Homologação local da experiência Shen Zhen Tao

## Veredito

**Implementação local disponível. Os cenários técnicos descritos passaram. A validação operacional e a aprovação visual continuam abertas.** Consulte a [matriz de 48 ideias](GOAL_20.md) para distinguir implementação, dependências operacionais e profundidade dos testes. A primeira rodada identificou 24 entregas parciais, 23 implementações e uma reutilização. Esta continuação reavaliou todas as lacunas e a privacidade do calendário público.

## Leitura da matriz

- 20 · Implementado com configuração operacional pendente
- 27 · Implementado e validado
- 1 · Reaproveitado e validado

As contagens classificam cada ideia uma vez. Configuração operacional inclui mídia aprovada, credenciais de criptografia, revisão de conteúdo, vínculos manuais e ativação de opções. Não há bloqueio de infraestrutura identificado. A evidência de cada linha limita o veredito. Os itens dependentes de acervo, por exemplo, não foram homologados com conteúdo real da escola.

## Resultados por etapa

|Etapa|Disponível localmente|Limite relevante|
|---|---|---|
|20A|Jornada por ID oficial, foto privada opcional, capítulos por vídeo, documentos, favoritos e retomada|Associação explícita de certificado ativo a promoção existente. Nenhuma faixa inferida. A foto exige autorização verificada e chave local.|
|20B|Resumo por dependente, mudanças de agenda, chamada sob afastamento, histórico de retornos, documentos e ciência|Assumir atendimento registra o próprio operador. O PDF despublicado continua indisponível.|
|20C|Visibilidade revogável de eventos, materiais da biblioteca, avisos, filtro de indicação, Hall pessoal e retrospectiva|Sem ranking ou exposição pública de menores. As regras de cobrança e de certificação foram preservadas.|
|20D|Busca operacional, comparativo mensal, despesas e lotes, três decisões de ciclo, pausa e retorno, modelos editáveis e WhatsApp individual|Retorno confirmado pelo operador. Nenhum preço atual é extrapolado para o passado. Aulas alteradas e exames têm novas preferências internas.|
|20E|Perfis com eventos públicos, capa infantil, faixas expansíveis, carrinho e demonstração do Portal no guia|Acervo, histórias, metodologia, idades e valores exigem aprovação da escola.|
|20F|Abertura com ou sem vídeo, ordenação e visibilidade de sete blocos opcionais, revisão desktop e celular|A prévia mostra composição e conteúdo. O site publicado continua sendo a referência do resultado renderizado.|
|20G|Testes HTTP, PostgreSQL e Chromium, builds, OpenAPI, Compose, conferência de dados e capturas|Aprovação visual humana, dispositivos físicos e uso com configurações reais da escola permanecem pendentes.|

## Implementação e reuso

- `apps/martial-arts-web/src` contém as mudanças em PortalApp, TrainingShelf, StudentPass, Editorial, Belts, páginas públicas, estilos e proxies. A jornada usa graduações e currículos oficiais. A consulta ao acervo continua sujeita ao escopo financeiro e acadêmico.
- `apps/admin/src` concentra a busca do painel, preferências, atendimento, presenças, treinamento, avisos, conquistas, matrículas, acordos, financeiro e editor. As permissões da API continuam sendo decisivas.
- `apps/api/src/modules/martial-arts` contém as extensões dos serviços e controladores dos respectivos domínios, inclusive o OpenAPI de gestão. Foram reaproveitados os eventos de auditoria, a seleção de destinatários, o processamento de PDFs, a biblioteca, os pagamentos e o controle de revisão.
- `packages/database/scripts` contém os cenários em `test-martial-portal-browser.mjs`, `test-curricula.mjs`, `test-cash.mjs` e `test-editorial.mjs`. O perfil de navegador de teste em `compose.dev.yaml` usa a rede do scanner e assinaturas montadas para leitura. As alterações anteriores do workspace, inclusive do 19C, permanecem separadas conceitualmente deste escopo. Nenhuma alteração do site Automotive foi necessária.

## Banco e integridade

A sequência continuou após a 073. O ledger SQL do domínio recebeu somente as migrations aditivas abaixo. A validação em `martial_arts_test` precedeu a aplicação local.

|Migration|Estruturas|
|---|---|
|[074](../packages/database/migrations/martial-arts/074_study_list.sql)|Estudo salvo e última consulta por aluno e recurso.|
|[075](../packages/database/migrations/martial-arts/075_cash_operations.sql)|Lotes, pagamentos vinculados e revisões de despesa.|
|[076](../packages/database/migrations/martial-arts/076_school_editorial.sql)|Versões editoriais e origem da campanha nas solicitações.|
|[077](../packages/database/migrations/martial-arts/077_community.sql)|Indicações revogáveis, preferências, perguntas e registros de ciência.|
|[078](../packages/database/migrations/martial-arts/078_collective_participation.sql)|Desafios, respostas e indicador de pesquisa no aviso existente.|
|[079](../packages/database/migrations/martial-arts/079_school_private_resources.sql)|Foto criptografada, eventos de autorização e vínculos versionados de materiais.|
|[080](../packages/database/migrations/martial-arts/080_manual_communication.sql)|Solicitações de abertura individual por operador, aviso, revisão e aluno. Sem texto ou telefone no histórico.|
|[081](../packages/database/migrations/martial-arts/081_academic_notice_preferences.sql)|Preferências internas da agenda e de exames, desativadas inicialmente.|
|[082](../packages/database/migrations/martial-arts/082_certificate_progression_links.sql)|Associação versionada entre certificado ativo e promoção, sem alterar nenhum dos dois registros.|

As migrations 074 a 078 foram preservadas. As migrations 079 a 082 passaram primeiro em banco isolado e depois no ambiente local. Em cada aplicação, a conferência das 12 tabelas foi repetida imediatamente antes e depois, com resumos e contagens idênticos. Isto é uma amostragem dos dados operacionais.

A comparação local de contagens e resumos de linhas em 12 tabelas foi estável. A referência anterior à 074 veio da medição final de 19C. Foram conferidos alunos, matrículas, graduação atual, promoções, exames, participantes de exames, avaliações, materiais, progresso de vídeo, pagamentos, cobranças e configurações da biblioteca. Isso não equivale a uma comparação binária de todos os bancos ou arquivos. Não houve reset, remoção de volumes ou criação de conteúdo escolar fictício em desenvolvimento. Uma falha de limpeza em uma execução preliminar pode ter deixado registros sintéticos apenas no ambiente de teste.

## Autorizações e decisões

- Sessões, organização e CSRF seguem a infraestrutura existente. A busca reusa os escopos de alunos, turmas e treinamento. O resumo técnico exige gestão de graduação e permissão de treinamento. A gestão de turmas autoriza cancelamentos. As permissões de leitura de alunos e turmas são necessárias para aniversários.
- O caixa exige leitura de relatórios e pagamentos. Despesas usam gestão de pagamentos e leitura de relatórios. O lote usa gestão de pagamentos e leitura de cobranças, além de leitura de responsáveis para pagador familiar. Não foram concedidos novos papéis operacionais.
- Comunicação usa gestão do Portal. O público financeiro exige leitura de cobranças e acesso financeiro do destinatário. Respostas de materiais não são reproduzidas no aviso. Preferências do painel não concedem acesso. A publicação de oferta exige gestão de planos além de gestão do site.
- Foram mantidos indisponíveis para menores os fluxos sem política específica de autorização, incluindo indicação pessoal, perguntas, respostas de pesquisa, divulgação de aniversário e exportação de retrospectiva. O Hall da Fama permanece privado. O tema e preferências de exibição podem ser guardados no navegador. Não há nova cópia offline do acervo ou do financeiro.
- A suspensão de cobrança refere-se ao acordo selecionado e aos períodos iniciados na vigência autorizada. Não se presume desconto em período parcial. O ajuste é manual. [Regras financeiras](requirements/MARTIAL_ARTS_FINANCE.md) e [comunicação](requirements/MARTIAL_ARTS_COMMUNICATION.md).

- A foto tem limite de 500 KB na interface. O servidor valida o formato real, gera miniatura WebP, cifra com chave existente e vincula a cifra à organização e ao aluno. O acesso do responsável exige vínculo acadêmico, contato autorizado e correspondência com a autorização registrada. A autorização é conferida pela escola, sem assinatura eletrônica. A foto não vai para a validação pública.
- O vínculo editorial não copia mídias. A publicação, revisão, matrícula, faixa, turma e regra financeira continuam na biblioteca. O vínculo de evento exige gestão de conteúdo e eventos. A identificação do evento no catálogo é liberada somente com inscrição confirmada.
- Os dados de teste ficam nos bancos isolados. Não houve abertura de conversas externas, envio de mensagem, alteração do Automotive ou ativação de pagamentos.

- A associação de certificado exige gestão de certificados e graduações, mais leitura de certificados. A consulta cruza organização, aluno e modalidade aplicável. Somente o vínculo mais recente e o documento ativo aparecem na jornada.
- Cancelamento individual autorizado pelo gestor de eventos é uma escolha conservadora para a ausência de política comercial sobre desistências. Exige inscrição gratuita confirmada, evento futuro publicado, ausência de cobrança e de chamada. Não foi criado cancelamento financeiro automático ou autoatendimento irrestrito.
- Cancelamentos e remarcações usam os horários contratados. Convites de exame usam participantes já registrados. As duas opções são internas, independentes e inicialmente desativadas.

## Evidências técnicas

|Verificação|Resultado|
|---|---|
|API e painel em contêineres locais, `pnpm check`, `pnpm test:unit` e `pnpm build`|24 testes da API e 15 do painel. Builds concluídos. O Vite informou chunks maiores que 500 kB.|
|Astro, `pnpm check`, `pnpm build`, `node scripts/test-tradition.mjs` e `node scripts/test-public-browser.mjs`|107 arquivos sem erro, aviso ou dica no check. Build, navegação e 32 cenários públicos de página e largura passaram. Há avisos de opções depreciadas de Vite no processo.|
|PostgreSQL isolado e navegador com `CURRICULUM_ONLY=1`|Autorização, versões e histórico, avaliação, exames, lista e revogação, dúvidas e aviso deduplicado, leitura, indicação, pesquisa dirigida, desafios e aniversários.|
|Financeiro e acadêmico em ambiente isolado|Duas pessoas e quatro matrículas na abertura, distribuição, filtros, despesa corrigida, lote familiar concorrente, duplicidade, pagador inválido, rejeição integral, saldo parcial, pausa com manutenção ou suspensão, retomada, encerramento e preservação de cobranças. Cancelamento de sessões futuras com conflito atômico.|
|Editorial e captação|Publicação, rascunho posterior, retirada de oferta após revisão do plano, página de campanha, link, submissão via proxy público, identificação da origem e histórico manual sem abrir contato externo.|
|Regressão geral `test-martial-portal-browser.mjs`|Seletores atualizados. Teste de scanner com PDF gerado localmente, acessos entre organizações, responsáveis, restrição de menores, autorização financeira, CSRF, revogação, notificações, presença, recuperação e suspensão. Processo de teste saiu com código zero. O servidor Astro auxiliar encerra por SIGTERM ao final.|
|Ambiente|Compose validado com `bash infra/scripts/compose-local.sh config -q`. Serviços com healthcheck saudáveis. Health, readiness e documento OpenAPI 3.1 responderam. Conferência de caminhos e `git diff --check` executadas.|

A suíte geral e a curricular foram executadas separadamente. Uma execução simultânea com a validação pública produziu 503 e timeout. As execuções em sequência passaram. O teste de acesso à foto de outro aluno foi alinhado à resposta 403 do guard acadêmico. A solicitação de encerramento envia a lista de turmas vazia como no painel.

Não foram repetidas todas as suítes históricas. Não houve disparos externos, leitura óptica de QR em aparelho físico, reconciliação externa da loja, uso de gravações reais da escola nem auditoria integral de contraste. Nenhuma simulação financeira foi lançada no banco operacional.

### Casos da continuação

- **Portal** retomou a segunda etapa após recarregar, concluiu o guia e conferiu cada linha do arquivo anual de um adulto com os dados da retrospectiva exibida.
- **Admin** salvou e reaplicou filtros das cobranças após recarregar e verificou a persistência da coluna oculta. A chamada aplicou os limites mínimo e máximo do filtro de ausências.
- **Site** abriu a faixa na página infantil por teclado e conferiu a próxima posição. A seleção de turma em Horários restringiu as linhas e preservou a turma ao iniciar uma aula experimental.
- **Player** passou nos testes do analisador de capítulos para títulos gerais, marcadores específicos dos vídeos 1 e 2 e segundos inválidos. O Chromium retomou o primeiro vídeo aos 9 segundos, avançou para os capítulos aos 2 e 5 segundos dos respectivos vídeos e conferiu a velocidade de 1,5×. Para reproduzir esse cenário adicional, execute a suíte curricular em banco isolado com `CURRICULUM_ONLY=1`, `CHAPTER_TEST=1` e os MP4 sintéticos montados para leitura em `/qa-video/1.mp4` e `/qa-video/2.mp4`. Foram gerados localmente com o FFmpeg do worker, usando cores sólidas, VP9, 64 × 64, 5 quadros por segundo e 12 segundos. Os vídeos ficam fora dos arquivos versionados.

- **test-martial-portal-browser.mjs** confere o Hall com registro de promoção e o vínculo de certificado, inclusive revisão inválida e retirada. A saída de encerramento do servidor de desenvolvimento contém SIGTERM durante a desmontagem da suíte, cujo processo principal terminou com código zero.
- **test-curricula.mjs** também verifica ativação e retirada das preferências de agenda e exame, repetição da caixa sem duplicação, aviso de revisão do evento, cancelamento da inscrição e rejeição da mesma revisão.

- **test-cash.mjs** verifica entrada e saída da chamada durante as pausas, vigência das cobranças, totais mensais, estornos e lote familiar concorrente.
- **test-editorial.mjs** verifica três trocas de acordo para duas matrículas por aluno. Compara a receita contratada antes e depois, a preservação do valor antigo, o ajuste explícito e a emissão idempotente. Também cobre o evento inicialmente privado, divulgação e retirada no perfil de professor, bloqueio de chaves inválidas e retirada da abertura publicada, busca com projeção mínima e histórico de atendimento.
- **test-curricula.mjs** cobre foto autorizada e revogada, responsável, outro aluno, outra organização, documento, inscrição, revisão do vínculo, leitura, modelo editável que não pode ser publicado diretamente e solicitação manual individual. As telas usam dados sintéticos.
- **Chromium** mediu o contraste do título do guia sobre fundo sólido em 18,42 para 1 e 16,62 para 1. Esses valores são específicos das amostras.

## Evidências visuais

[Carteirinha mobile](screenshots/20/foto-privada-390.png) · [Carteirinha desktop](screenshots/20/foto-privada-1440.png) · [Dependentes](screenshots/20/familia-390.png)

O avatar geométrico é uma imagem de teste criada no navegador. Não foi usada fotografia pessoal.

[Início desktop](screenshots/20/inicio-1440.png) · [Início mobile](screenshots/20/inicio-390.png) · [Trilha clara](screenshots/20/trilha-alternativa-390.png) · [Trilha escura](screenshots/20/trilha-390.png) · [Avaliação por turma](screenshots/20/turma-768.png) · [Caixa desktop](screenshots/20/caixa-1440.png) · [Caixa mobile](screenshots/20/caixa-390.png) · [Lote mobile](screenshots/20/lote-390.png) · [Editor tablet](screenshots/20/editorial-768.png) · [Guia desktop](screenshots/20/guia-1440.png) · [Guia mobile](screenshots/20/guia-390.png).

As capturas usam perfis sintéticos em bancos isolados. Os fluxos cobrem larguras de 1440, 768 e 390 px, os dois temas em telas representativas, movimento reduzido, abertura com teclado e verificações de foco e largura. O caixa mobile foi revisto após detectar excesso de largura. As datas dos controles nativos seguem o idioma do navegador. A [pasta de evidências](screenshots/20/) contém 29 arquivos. Aprovação visual pendente.

## Como avaliar

1. Consulte `bash infra/scripts/compose-local.sh ps`. Os serviços locais ficaram ativos. Acesse o [Portal](http://localhost:4322/portal/), que redireciona visitantes à autenticação. Use uma sessão autorizada. Alterne o dependente, confira a graduação, aplique o filtro de faixa, salve um material elegível e confira a retomada. Sem acervo autorizado, o estado vazio é esperado.
2. No [painel](http://admin.localhost:5173/martial-arts/attendance), confira a Central do professor, abra o mapa e selecione uma turma. Use Ctrl+K para alternar áreas. Em Avisos, revise a audiência. Em Treinamento, abra a prévia do material.
3. Em [Relatórios](http://admin.localhost:5173/martial-arts/reports), compare vencimento, recebimento e despesa. Abra a revisão do lote em Financeiro. Em Matrículas, confira a prévia antes de qualquer alteração. Faça testes de escrita somente com fixtures isoladas.
4. Confira [Comece aqui](http://localhost:4322/comece-aqui/), [Infantil](http://localhost:4322/kung-fu-infantil/) e [Revista](http://localhost:4322/revista/). A ausência de material publicado deve ser respeitada. Revise uma publicação no editor sem expor dados privados.
5. Para repetir a automação, use o perfil `portal-browser` de desenvolvimento com imagem atualizada e bancos de teste já provisionados. O [guia curricular](requirements/MARTIAL_ARTS_CURRICULUM.md) documenta o comando. Troque o destino de capturas por `docs/screenshots/20`. Omita `CURRICULUM_ONLY` para a regressão geral. Na execução local foram montadas as fontes do workspace e dependências já presentes para evitar reconstruir imagens antigas.

6. Em Alunos, confira a autorização e teste a foto privada somente com material autorizado. Compare o PDF e a página pública de validação. Remova ou revogue e consulte novamente o Portal.
7. Na prévia de um material publicado, abra Documentos e eventos, salve o vínculo e ative a ciência se necessário. Confira a área privada e tente novamente depois de retirar o vínculo. A leitura não altera a avaliação.
8. Em Avisos, salve um modelo, reutilize o texto em um rascunho, escolha a matrícula e confira a audiência. A contagem de solicitações de abertura de WhatsApp não representa leitura. Não é necessário abrir conversas reais para testar a publicação interna.
9. Em Dados da escola, escolha Abertura e seções da página inicial, altere a ordem e confira as duas prévias. Mantenha em rascunho os conteúdos ainda não autorizados.

10. Em Certificados, relacione um certificado ativo à promoção correspondente quando a escola já tiver conferido a relação. O aluno abre a data da jornada para consultar o documento. Desvincular mantém os dois registros.

Não houve commit, push, merge, deploy ou ativação de provedor externo. Não há medição confiável do consumo total de tokens ou do tempo integral da sessão.
