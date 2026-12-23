# GOAL 21 · Guara Motors

## Veredito local

Implementação local das 26 frentes e do controle de apresentação presencial. O detalhamento por ideia, base reaproveitada, teste e limite está na [matriz](GOAL_21.md). Aprovação humana de design e liberação operacional pendentes. As prévias são representações no painel. A publicação de material real depende da equipe. Sem expansão de inteligência de demanda, criação de artes, campanhas ou editor visual. Nenhuma regra acadêmica mudou.

## Etapas e roteiro do proprietário

1. **21A** — Em [Estoque](http://automotive.localhost:4321/veiculos/), use busca guiada, salve um favorito e compare até três veículos. Em [Minha garagem](http://automotive.localhost:4321/garagem/), escolha os veículos para visita. A lista usa slugs públicos locais e recarrega as fichas. Em Recentes é possível limpar ou desativar. O perfil de uso orienta a escolha dos filtros.
2. **21B** — No [estoque do painel](http://admin.localhost:5173/automotive/vehicles), revise as preferências da vitrine e as coleções. Em cada ficha, preencha presença, preparação, autorização e transparência. Confirme capa, preço e requisitos do servidor. Use a galeria para organizar fotos. O controle de novidades usa a data de publicação, exige configuração em dias e não comprova entrada física. O histórico de redução começa com as alterações registradas.
3. **21C** — No [Radar](http://automotive.localhost:4321/radar/), guarde o link individual e use-o para gerenciar o interesse. Na ficha, escolha o assunto de contato. Selecione até dez veículos e solicite horário. Em Agendamentos, confira cada estado antes de confirmar. O servidor revisa também o estoque vinculado à chegada convertida. Uma conversa sobre uma chegada sem veículo convertido não atesta presença física. Não há reserva ou promessa de test-drive.
4. **21D** — Em [Interessados](http://admin.localhost:5173/automotive/leads), abra uma ficha, confira as sugestões de duplicidade e verifique a identidade antes de associar visitas ou interesses ativos. Veja o histórico e abra uma negociação por veículo. Selecione o vendedor. No funil, abra a negociação, ajuste a etapa e agende uma tarefa. Use Agenda para revisar prazos e registrar o resultado. A organização continua separada e o cancelamento do Radar retira a preferência da visão do perfil.
5. **21E** — Habilite a avaliação em Preferências da vitrine somente se a loja aceitar solicitações. Em Tenho interesse, o visitante pode fornecer os dados e duas fotos opcionais. Revise o usado na ficha do contato. A aquisição confirmada gera um único rascunho sem publicação. Confira a identificação e o catálogo. Na negociação, salve a proposta como rascunho, revise valores e validade e finalize explicitamente. Use Link privado e PDF. Envie o link apenas ao destinatário autorizado. A revisão invalida o link anterior. A página remove o segredo do endereço e a leitura exige o link original. A impressão usa o navegador.
6. **21E · fechamento** — Confira estoque, proposta, troca, data, preço efetivo, recebimento declarado e entrega. Confirme a venda explicitamente. A transação atualiza o estoque e a negociação. Correções exigem justificativa e permissão. Uma reversão preserva a venda anterior, reabre a negociação e invalida a associação pública da entrega. Uma nova venda requer nova autorização editorial.
7. **21F** — Consulte Operação do estoque na visão geral. O período delimita vendas e tempo médio, os indicadores de estado refletem o estoque corrente. Registre a data confiável de entrada para medir permanência. Em cada ficha registre aquisição e demais custos em reais. Corrija por revisão justificada. O resultado bruto usa preço efetivo menos aquisição e despesas registradas. A troca já integra o valor negociado e não entra novamente. Sem aquisição registrada, confira os dados antes de interpretar resultados. Não há fluxo de caixa ou conciliação bancária.
8. **21G** — Em Estoque, prepare os textos e referências de capa pelos slugs dos anúncios. Revise cada autorização antes de publicar no [Guia](http://automotive.localhost:4321/guia/) ou em [Entregas](http://automotive.localhost:4321/entregas/). A entrega exige venda registrada, entregue e veículo publicado. Use Arquivado e retire a autorização para suspender a história. Revise separadamente a autorização de cada mídia na origem.

## Dados e permissões

Core 023 registra apenas as chaves automotive.deals.manage, automotive.trade.manage, automotive.offers.manage, automotive.sales.manage, automotive.costs.manage e automotive.editorial.manage. Nenhum perfil operacional recebeu concessão automática. Solicitar atribuição pelo processo autorizado. A consulta de interessados, visitas e veículos continua dependendo dos respectivos acessos. Vendedores não gestores ficam limitados à atribuição nas negociações, propostas e tarefas. A gestão de vendas exige também permissões de negociação e transição. A correção exige vehicles.status.correct. A aquisição exige vehicles.create e o uso de avaliação na proposta exige trade.manage.

Automotive 020 cria o histórico comercial com revisões e projeção corrente. Automotive 021 adiciona veículos por visita. As três migrations foram aplicadas primeiro em bancos isolados de teste e depois localmente. A comparação de contagens e assinaturas de 43 conjuntos anteriores foi idêntica nas duas etapas, excluindo do segundo comparativo apenas a nova tabela vazia. A verificação abrangeu vínculos e permissões atribuídas, sem representar auditoria de todos os arquivos binários. Não houve atribuição artificial de presença, venda ou custos.

Rotas privadas usam a sessão do painel, organização, autorização e CSRF nas mutações. Os links de proposta usam segredo vinculado à organização, identificador e revisão. A resposta pública limita os campos e a página é privada, sem cache. Use VITE_AUTOMOTIVE_PUBLIC_ORIGIN para definir a origem pública fora dos hosts locais. Fotos da troca são reprocessadas e armazenadas no registro restrito. O [guia de mídia](architecture/MEDIA_STORAGE.md) registra os limites. O operador continua responsável por retirar dados pessoais dos textos e fotos editoriais.

## 21H · validação

As alterações concentram-se em apps/automotive-web, apps/api/src/modules/automotive, apps/admin/src/modules/automotive/inventory, lista de rotas do proxy, notificações do Admin, migrations e scripts de integração. A API reutiliza o fluxo de estoque, os contatos, o bloqueio transacional do Radar, a agenda e a mídia existente.

- pnpm check, pnpm test:unit e pnpm build em API, Admin e automotive-web. 24, 15 e 8 testes unitários passaram. Sem script lint independente nesses workspaces. Avisos de tamanho de chunk do Admin e configuração obsoleta do Vite no Astro.
- [Integração HTTP e PostgreSQL](../packages/database/scripts/test-guara.mjs) no executor de estoque com organizações sintéticas. Cobertura de publicação, presença e reserva, consulta pública, retirada, filtro, troca privada, custos, tarefa, revisão, proposta, expiração e revogação. Duas requisições simultâneas de fechamento resultaram em 200 e 409. Testada reversão seguida de nova venda sem republicar entrega anterior. Testados vínculo manual, identificação inválida e opt-out. A verificação telefônica usou estado isolado de teste, sem disparo real.
- Docker Compose local validado com bash infra/scripts/compose-local.sh config -q. Health, readiness, OpenAPI, catálogo e Admin responderam HTTP 200. Verificadas rotas comerciais no documento da API. git diff --check sem erros.

## Evidências visuais

[Playwright e Chromium](../packages/database/scripts/test-guara-browser.mjs) com fixtures isoladas, temas claro e escuro, 390, 768 e 1440 px, preferência de movimento reduzido. Foram verificadas as dimensões de 17 telas ou estados nas seis combinações e da entrega preenchida em tablet. As 103 leituras não indicaram transbordamento horizontal do documento. O roteiro incluiu foco e ativação pelo teclado, arraste, zoom, seleção de dois veículos, reabertura de proposta, geração de PDF em memória, gravação de negociação via proxy e leitura de histórico. Contraste amostrado em h1 do estoque e do funil no celular, aproximadamente 18,4 para 1 no claro e 16,7 para 1 no escuro.

| Experiência | Capturas representativas |
|---|---|
| Descoberta | [Início](screenshots/21/inicio-1440-light.png) · [Estoque](screenshots/21/estoque-390-light.png) · [Busca](screenshots/21/busca-768-light.png) |
| Garagem | [Favoritos](screenshots/21/favoritos-390-dark.png) · [Comparação](screenshots/21/comparar-768-dark.png) · [Ficha](screenshots/21/ficha-1440-dark.png) |
| Atendimento | [Radar](screenshots/21/radar-390-dark.png) · [Visita](screenshots/21/agenda-390-light.png) · [Troca](screenshots/21/troca-390-light.png) |
| Comercial | [Funil](screenshots/21/funil-390-dark.png) · [Perfil](screenshots/21/perfil-1440-light.png) · [Proposta](screenshots/21/proposta-390-dark.png) |
| Operação | [Painel](screenshots/21/painel-1440-light.png) · [Estoque interno](screenshots/21/presenca-1440-light.png) |
| Editorial | [Guia](screenshots/21/guia-1440-light.png) · [Entrega](screenshots/21/entregas-768.png) |

O primeiro roteiro revelou o recorte do menu com nomes longos, a falta de rotas no proxy local e um seletor de organização antigo. Os três foram corrigidos. As áreas de cor uniforme nas fotos são arquivos sintéticos de teste. A identidade da loja não foi substituída por essas imagens.

## Reprodução em ambiente isolado

Use o Compose de desenvolvimento com postgres-test inicializado, migrations Core e Automotive atualizadas nos bancos _test e a imagem portal-browser correspondente à árvore atual. O comando abaixo pressupõe imagem atualizada, diretório de capturas gravável e serviços de teste existentes. O executor verifica o ambiente de teste. Evite apontar o serviço para a rede operacional.

```sh
bash infra/scripts/compose-local.sh config -q
bash infra/scripts/compose-local.sh run --rm -T --no-deps \
  --entrypoint sh -e INVENTORY_STOREFRONT=1 -e GM_TEST=1 -e GM_VISUAL=1 \
  -v "$PWD/docs/screenshots/21:/qa" portal-browser -ec \
  'pnpm --filter @platform/api build && pnpm --filter @platform/automotive-web build && exec node packages/database/scripts/test-inventory.mjs'
```

Na execução local, a imagem de navegador estava defasada. Foram montados os builds dos containers locais, fontes do Admin, testes e dependências do workspace em modo de leitura. A receita acima para uma imagem nova não foi executada literalmente. Para integração sem Chromium omita GM_VISUAL. Os scripts não habilitam envios reais.

## Limitações e revisão

- O checklist oferece simulações de composição. A prévia não renderiza a página Astro completa dentro do Admin. O guia e a galeria usam capas de estoque já autorizadas. Não foi criado upload editorial independente.
- As escolhas de janela, aceitação de troca, classificação de fotos, garantia, laudo e textos são da equipe. O fluxo de desconto registra a autorização declarada, sem criar política de alçadas. A entrega exige revisão dos dados e das imagens antes da publicação.
- A garagem recarrega as fichas em grupos de quatro. Slugs retirados podem deixar de aparecer. Os filtros de coleção combinam as condições preenchidas. As colunas do funil agrupam a página atual. O perfil apresenta candidatos para revisão e não unifica cadastros.
- Aprovação visual humana, testes em aparelho físico, auditoria exaustiva de acessibilidade, integrações externas e homologação dos textos comerciais seguem fora da evidência automatizada. A validação não abrange todas as combinações de permissões ou todos os formulários no navegador. Regressão compartilhada limitada ao check, build e testes do Admin. Nenhuma suíte escolar independente foi executada.
- Ambiente local apenas. Nenhum commit, push, merge ou deploy. Sem medição confiável de tokens.

### Encerramento da execução

Uma rodada terminou com sinal 143 após a última asserção. O teste passou a esperar explicitamente o encerramento do Vite. A repetição completa com Node executado diretamente no container descartável terminou com código 0, incluindo as 103 verificações de layout, o PDF, a integração PostgreSQL e a regressão do catálogo. Tempo observado de trabalho local de aproximadamente 40 minutos.
