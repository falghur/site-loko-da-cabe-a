# Loja Martial Arts

## Operação integrada

Loja abre em Produtos. Acesse Categorias e Estoque pelo catálogo. Em Pedidos, confira a reserva, registre manualmente o pagamento externo e confirme a retirada quando ela ocorrer. Com a migration 086, registrar pagamento usa `awaitPickup=true`. A venda baixa o estoque na transação e o pedido fica pronto. A retirada grava autoria e horário e conclui o pedido. Não crie uma segunda venda no balcão. Para desfazer pagamento de pedido pronto, use o estorno autorizado da venda.

O método anterior sem `awaitPickup` continua disponível para conclusão conjunta. Antes da atualização do banco, a interface apresenta a operação conjunta. A identidade de um comprador público não é deduzida de seu telefone.

## Integração com o caixa no GOAL 20

O indicador inclui pagamentos de cobranças do tipo loja. Para quem pode consultar vendas, também inclui vendas pagas sem cobrança vinculada e com método registrado. Não some novamente pedidos, vendas ou reservas. Confira a data de pagamento e a data de estorno separadamente. O pedido mantém o fluxo de retirada e as notificações já configuradas. Consulte [limites de cobertura do caixa](MARTIAL_ARTS_FINANCE.md).

Acesse [a loja no painel local](http://admin.localhost:5173/martial-arts/store) e [a vitrine local](http://localhost:4322/loja/). A vitrine usa `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` e começa fechada. A escola precisa estar publicada para a vitrine abrir.

## Operação

1. Crie uma categoria e um produto. Associe opcionalmente o produto às modalidades atendidas; a vitrine permite filtrar por elas. Categoria informa o tipo do item, modalidade informa a prática a que se destina. Informe um SKU para o item simples ou um SKU por combinação de atributos. Digite preço e custo em reais, como `149,90` ou `1.299,99`; o painel converte exatamente para centavos ao salvar.
2. Ao salvar, o produto fica como rascunho e abre sua edição. A seção **Fotos do produto** fica logo abaixo: escolha várias imagens ou arraste-as para a área indicada, confira as prévias, informe texto alternativo e envie. O painel mostra o progresso e deixa escolher capa e ordem. A retirada pede confirmação. As variantes WebP ficam no armazenamento local de mídia em `martial-arts-store`.
3. Registre uma entrada em **Estoque**. O disponível é o físico menos o reservado. Ajustes exigem justificativa.
4. Mantenha o produto e a categoria ativos e ao menos um SKU ativo para publicar. Estoque zerado não impede publicação; a vitrine mostra o item como indisponível. Publicar o produto e habilitar a vitrine são ações independentes. A seção de configuração da vitrine está no topo da página **Produtos**. Clientes podem pedir retirada pelo carrinho sem criar conta de aluno. O telefone serve para a escola combinar o atendimento. E-mail é opcional e ainda não há disparos automáticos. A escola ainda precisa definir a retenção dos contatos.
5. Confirme o pedido para reservar estoque. Cancele ou libere uma reserva vencida para devolver a quantidade ao disponível. A conclusão registra o pagamento manual e consome a reserva.
6. Em **Vendas**, registre compras presenciais e imprima o comprovante interno. Compras vinculadas a aluno podem gerar saldo no financeiro. Pagamentos de balcão são registros manuais. O estorno integral da venda exige justificativa e devolve os itens ao estoque; estornar um pagamento de loja exige `martial_arts.store.financial.correct`.

## Permissões e banco local

As migrations `core/009` e `martial-arts/017–025` foram verificadas nos bancos isolados e aplicadas ao Docker local. A migration 025 relaciona produtos às modalidades sem tornar essa relação obrigatória. A migration `core/009` registra as chaves de permissão no catálogo; por segurança, ela não concede permissões a papéis existentes.

O template `martial_arts_owner` contém as permissões operacionais da loja. Para atualizar um papel owner já existente e usado por um administrador autorizado:

```bash
docker compose --profile tools run --rm -it db-tools --filter @platform/database auth:provision school-role owner
```

O provisionador adiciona apenas permissões ausentes, preserva permissões extras e pode ser repetido. Ele não cria conta, não muda credenciais ou vínculos e não altera outras funções. `martial_arts_instructor` continua sem permissões de loja.

Papéis são globais no banco central. Antes de conceder permissões a qualquer papel customizado, confira todas as organizações que têm vínculos ativos com ele. No ambiente local auditado, `martial_arts_owner` estava vinculado a uma única organização escolar. Para um papel customizado, uma permissão pode ser adicionada explicitamente com:

```bash
docker compose --profile tools run --rm db-tools --filter @platform/database auth:provision role-permission NOME_DO_PAPEL martial_arts.store.products.read
```

Substitua o papel pelo já provisionado para o operador e repita para as operações necessárias. A lista de chaves está na [migration de permissões](../../packages/database/migrations/core/009_martial_arts_store_permissions.sql). Leitura e gestão são permissões distintas. Descontos, pagamentos, estornos, custos e configuração da vitrine exigem permissões próprias. Pagamentos de mensalidade continuam usando `martial_arts.payments.manage`; pagamentos vinculados a compra da loja usam `martial_arts.store.financial.correct` para o estorno.

O painel consulta novamente `/auth/me` e `/auth/organizations` a cada 30 segundos. Esses endpoints leem as permissões atuais do papel, e a API autoriza cada requisição contra o banco. Assim, sessões existentes mantêm o login e recebem as permissões novas na atualização periódica do painel; não é necessário logout/login. Recarregar a página busca as permissões imediatamente.

## Validação

Na organização local configurada em `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID`, o identificador pertence a **Martial Arts Smoke** e a escola está publicada. A tabela `store_settings` ainda não tinha registro para a organização; sem ele, a loja assume `public_enabled = false` e o catálogo público retorna HTTP 200 com lista vazia. No GOAL 13C.3, a proprietária autorizou habilitar a vitrine local. A configuração foi gravada para essa organização, e o produto já publicado apareceu no catálogo imediatamente. Cartões e detalhes mostram “Sem foto disponível” quando não há fotos.

A integração em PostgreSQL isolado cobre venda com desconto, pagamento parcial, concorrência de venda e estorno, envio repetido do pedido, disputa pela última unidade, cancelamento e conversão da reserva. Também cobre processamento e visibilidade de fotos pelo serviço e mantém produto publicado sem estoque visível como indisponível. Playwright percorre cadastro e publicação, filtro por modalidade, upload de várias fotos, escolha de capa, venda presencial, pedido público, conclusão, cancelamento com liberação de reserva e acesso negado. Capturas desta validação responsiva e do painel claro/escuro ficam em `docs/screenshots/goal13c2/`; as capturas da implementação inicial permanecem em `docs/screenshots/goal13c/`.

Execute o fluxo visual local com Docker, usando o PostgreSQL temporário `_test`:

```bash
docker compose --profile browser --profile test run --rm \
  -v "$PWD/packages/database/scripts:/workspace/packages/database/scripts:ro" \
  -v "$PWD/apps/api/src:/workspace/apps/api/src:ro" \
  -v "$PWD/apps/admin/src:/workspace/apps/admin/src:ro" \
  -v "$PWD/apps/admin/vite.config.ts:/workspace/apps/admin/vite.config.ts:ro" \
  -v "$PWD/apps/martial-arts-web/src:/workspace/apps/martial-arts-web/src:ro" \
  -v "$PWD/docs/screenshots/goal13c2:/screenshots" \
  -e ADMIN_SCREENSHOT_DIR=/screenshots --entrypoint node auth-browser \
  /workspace/packages/database/scripts/test-school-store-browser.mjs
```

## Pedidos e consultas de disponibilidade

Para um item em estoque, o visitante escolhe a variação e a quantidade. **Solicitar reserva** abre a revisão de um único item. **Adicionar ao carrinho** mantém a seleção de vários itens. Os dois caminhos usam o mesmo envio de pedido. A escola confirma a disponibilidade e combina a retirada depois do envio, sem pagamento online.

Para uma variação publicada elegível a pedidos e sem estoque, **Consultar disponibilidade** registra interesse em **Loja → Pedidos**. A consulta preserva a variação escolhida e sua referência, sem reserva, venda ou cobrança. A lista mostra a origem do contato. Depois da reposição, o operador pode converter a consulta e reservar pelo mesmo fluxo transacional de um pedido comum.
