# Estoque Automotive

## Aprovação comercial

O estoque aceita carros, motos e outros veículos. Preço é obrigatório na publicação. Veículos vendidos continuam visíveis com indicação de venda concluída. O catálogo inicial de marcas e modelos pode ser editado por administradores autorizados. O estado reservado é gerenciado pela equipe. Os pontos de contato aprovados são WhatsApp e formulário de interesse. Múltiplos links manuais de posts e Reels serão associados a cada veículo na etapa própria.

## Campos e validação

| Campos | Rascunho | Carro | Motocicleta | Outro |
| --- | --- | --- | --- | --- |
| Organização e UUID | Sessão e servidor | Obrigatório | Obrigatório | Obrigatório |
| Código interno de estoque | Informado na criação ou gerado | Obrigatório | Obrigatório | Obrigatório |
| Slug, categoria, marca e modelo | Opcionais | Obrigatório | Obrigatório | Obrigatório |
| Anos de fabricação e modelo, quilometragem, cor, combustível, transmissão, descrição e preço | Opcionais | Obrigatório | Obrigatório | Obrigatório |
| Carroceria | Opcional | Obrigatório | Opcional | Opcional |
| Cilindrada | Opcional | Opcional | Obrigatória para combustível diferente de elétrico | Opcional |
| Versão, motor, portas, equipamentos e destaque | Opcionais | Opcionais | Opcionais | Opcionais |
| Placa | Opcional e privada | Opcional e privada | Opcional e privada | Opcional e privada |
| Capa verificada | Opcional | Obrigatória | Obrigatória | Obrigatória |

Rascunhos aceitam dados incompletos. Um modelo selecionado exige marca e categoria compatíveis. O preço é armazenado como inteiro grande e serializado como número inteiro seguro em centavos de BRL. Preços de rascunho podem ser nulos ou zero. Publicação exige valor positivo. Quilometragem em km admite zero. Anos começam em 1886 e terminam dois anos após o calendário UTC do serviço. Quando ambos são informados, o ano-modelo pode ficar até um ano abaixo ou dois anos acima do ano de fabricação.

A categoria é uma tabela de referência com chave estável, rótulo em pt-BR e regras de carroceria e cilindrada. Uma categoria nova é cadastrada por migration e associada aos modelos pertinentes, preservando as categorias existentes. Tipos adicionais de atributo exigem contratos e validações explícitos. No estoque, campos de busca comuns são relacionais.

O código interno é imutável na API. O slug aceita minúsculas ASCII, números e hífens, com até 120 caracteres. É único por organização e fica imutável após a primeira publicação. Duplicidades retornam 409. O identificador público combina a organização explícita com o slug.

## Catálogo e persistência

| Entidade no schema `platform` do Automotive | Relações |
| --- | --- |
| `vehicle_categories` | Referência global, gravada por migrations. |
| `vehicle_brands`, `vehicle_models`, `vehicle_model_categories` | Marcas e modelos pertencem à organização. Um modelo pertence a uma marca e pode ser associado a várias categorias. A aplicabilidade da marca decorre dos modelos compatíveis. |
| `vehicles` | PK composta por organização e veículo. FKs compostas validam organização, marca, modelo e categoria. Código e slug têm unicidade por organização. |
| `vehicle_features`, `vehicle_feature_links` | Equipamento da organização, opcionalmente restrito por categoria. Associação N:N explícita por veículo. |
| `vehicle_verified_covers` | Referência de capa verificada do mesmo veículo e organização. O runtime registra metadados de fotos processadas pelo serviço de mídia. |
| `vehicle_events` | Histórico de criação, edição, publicação, ocultação, venda, correção e arquivamento. O runtime tem inserção e leitura. |

Nomes são normalizados por caixa, acentos e espaços para detectar duplicatas. As listas ordenam por nome normalizado e ID. Desativação preserva referências e nomes legíveis. Novas associações e publicações exigem marca e modelo ativos. Relações de modelos ou de equipamentos em uso impedem alterações incompatíveis. Equipamentos são associados explicitamente, sem preenchimento a partir da marca ou do modelo.

O catálogo inicial é importado por organização via `POST /catalog/starter`. Inclui apenas os nomes Toyota Corolla e Honda CG 160 e a categoria correspondente. Executar novamente preserva as edições e evita duplicatas. Nomes factuais são usados como identificadores de catálogo. Os registros importados não representam estoque. [Toyota Corolla](https://media.toyota.com.br/3323246f-2196-4358-9a12-2c9b95a83dbf.pdf) · [Honda CG 160](https://www.honda.com.br/motos/nova-honda-bros-e-cg-160)

## Estados comerciais e publicação

| Estado atual | Mudanças ordinárias |
| --- | --- |
| `available` | `reserved` ou `sold` |
| `reserved` | `available` ou `sold` |
| `sold` | Correção explícita para `available` ou `reserved`, com permissão específica e justificativa |

A venda registra `soldAt`. A correção remove o timestamp operacional e conserva a transição no histórico. Arquivamento define `archivedAt`, oculta o registro e encerra mutações ordinárias. Toda mutação de veículo usa a revisão corrente e um lock de linha. Revisões vencidas retornam 409. A transição e o seu evento são gravados na mesma transação. O evento registra autor, organização, veículo, estado, revisão e timestamp, além da justificativa em correções. Placa, credenciais e cargas completas ficam fora do histórico.

Publicação e estado comercial são independentes. O público vê apenas `published` sem arquivamento. Disponíveis aparecem primeiro na ordenação padrão, seguidos de reservados e vendidos. Vendas conservam a publicação anterior. O status deve acompanhar o preço na apresentação futura para evitar representar vendidos como ofertas disponíveis.

Publicação exige capa verificada. A API de estoque não aceita `coverId` como entrada. Uma FK composta vincula a capa ao próprio veículo e uma constraint impede `published` sem capa. As regras por categoria são aplicadas no serviço e no banco. A API de mídia registra as três variantes após processamento e verifica os arquivos da capa ao publicar. Os testes HTTP enviam fotos sintéticas pelo endpoint multipart. [Operação de mídia](../architecture/MEDIA_STORAGE.md)

## API administrativa e permissões

Prefixo `/admin/automotive/{organizationId}`. Exige a sessão central selecionada para a organização, vínculo ativo Automotive, `automotive.admin.access` e a permissão da operação. O administrador de plataforma segue as mesmas regras. A migration registra as novas permissões sem atribuições.

| Rota relativa | Método | Permissão após `automotive.` |
| --- | --- | --- |
| `/vehicles`, `/vehicles/{id}` | GET | `vehicles.read` |
| `/vehicles` | POST | `vehicles.create` |
| `/vehicles/{id}` | PATCH | `vehicles.update` |
| `/vehicles/{id}/publish`, `/vehicles/{id}/hide` | POST | `vehicles.publish` |
| `/vehicles/{id}/status` | POST | `vehicles.status.manage` |
| `/vehicles/{id}/correct-status` | POST | `vehicles.status.correct` |
| `/vehicles/{id}/archive` | POST | `vehicles.archive` |
| `/catalog/categories`, `/catalog/{kind}` | GET | `catalog.read` |
| `/catalog/{kind}`, `/catalog/starter` | POST | `catalog.manage` |
| `/catalog/{kind}/{id}` | PUT | `catalog.manage` |
| `/catalog/{kind}/{id}/deactivate` | POST | `catalog.manage` |

`kind` aceita `brands`, `models` e `features`. O cliente de servidor segue o guia da ponte privada. Mutações exigem `Origin` da ponte e `X-CSRF-Token`. O painel compartilhado encaminha essas rotas pelo Vite na mesma origem.

A listagem do estoque oferece `page`, `pageSize`, `search`, `category`, `status`, `minPrice`, `maxPrice` e `sort`. O admin aceita `brandId`, `modelId`, `publication` e `archived`. Ordenações aceitas são `recent`, `price-asc`, `price-desc` e `availability`. Páginas retornam `items`, `page`, `pageSize` e `hasMore` com até 100 itens. Erros retornam `erro` e, quando aplicável, `fields`. O OpenAPI lista contratos de entrada e saída.

## API pública

`GET /public/automotive/vehicles?organization=<uuid>` e `GET /public/automotive/vehicles/{slug}?organization=<uuid>`. O core confirma o tipo Automotive da organização indicada. A consulta aplica o mesmo UUID no banco do estoque. Slug desconhecido ou privado retorna 404. A lista aceita os filtros comuns, com `brand` e `model` em texto. Em falha de banco, o serviço retorna erro de indisponibilidade.

A projeção pública entrega slug, categoria, nomes de marca e modelo, atributos de apresentação, preço em centavos, capa dimensionada, equipamentos, destaque e estado comercial. A listagem retorna somente a capa; o detalhe inclui a galeria ordenada e suas variantes. O contrato estende os campos de apresentação do GOAL 04 para outras categorias. Campos opcionais podem ser nulos no transporte, incluindo carroceria. A integração Astro em SSR adapta nulos e categorias ao contrato da tela e mantém `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` no servidor. Placa, código de estoque, IDs administrativos, revisão e auditoria pertencem à API privada. [Arquitetura pública](../architecture/PUBLIC_INVENTORY.md)

O catálogo público SSR usa a API para homepage, busca, filtros, detalhe e metadados, com 12 resultados por página. A origem da organização não pode ser sobrescrita na URL. Disponíveis aparecem primeiro; reservados e vendidos permanecem visíveis quando publicados. Veículos vendidos mostram o preço como registrado e não recebem ação de negociação. Fotos usam a API same-origin e deixam de ser entregues após ocultação ou arquivamento. A configuração local mantém indexação desligada. [Detalhes de renderização, cache e mídia](../architecture/PUBLIC_INVENTORY.md)

Os contatos usam configuração comercial específica da organização; os detalhes estão em [Contato comercial e interessados](../architecture/AUTOMOTIVE_CONTACTS.md). WhatsApp contextual aparece somente quando o número está configurado. Veículos disponíveis recebem uma consulta comercial, reservados orientam confirmar a situação e vendidos consultam opções semelhantes. O formulário geral fica em `/contato/`; o contextual é apresentado em detalhe publicado quando habilitado pela organização.

## Configuração comercial e leads

Migrations versionadas: `core/004_automotive_contacts_permissions.sql` registra as permissões e `automotive/006_commercial_contacts.sql` cria configurações, leads, proteção de duplicidade/abuso e eventos. Nenhuma migration atribui as novas permissões a papéis existentes. A administração usa `automotive.settings.read/manage` e `automotive.leads.read/manage`, validando sessão, organização, vínculo, origem e CSRF com a infraestrutura compartilhada.

O DTO público de configuração contém apenas nome, canais, horário, perfil social, template permitido e estado do formulário; não contém auditoria nem metadados internos. `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` seleciona a organização via servidor. A rota pública de leads não aceita organização do navegador: o site injeta a configuração autorizada e usa a ponte privada existente.

Os leads têm status `new`, `in_progress`, `completed` e `archived`, revisão e eventos. O snapshot de veículo preserva a identificação comercial mesmo após mudanças no inventário. O painel fornece busca, filtros, paginação, detalhes, observações internas, mudanças de estado e link manual de WhatsApp. Dados pessoais não são enviados em URL ou logs. Não há API de delete para o runtime. Arquivar não exclui os dados. Política de retenção, prazo e texto jurídico precisam ser definidos pela empresa antes de ativar o formulário para o público; exclusão autorizada é procedimento controlado por operador, descrito no guia de contatos.

A proteção contra repetição usa uma chave UUID por envio; o limitador guarda HMAC organizacional do telefone e janela temporal, não o número em claro. Honeypot preenchido não cria lead. O formulário exige consentimento para responder à solicitação e não assina o visitante para marketing.

Os links manuais do Instagram da GOAL 07B permanecem associados ao veículo publicado conforme a regra anterior. Eles não implicam verificação de autoria, disponibilidade, licença ou relação comercial; o sistema não busca URLs, cria previews/embeds nem chama a Meta.

## Isolamento e comandos

A autorização consulta a sessão e o vínculo no core antes de cada operação. As FKs no banco Automotive garantem coerência entre registros da mesma organização. Uma revogação já confirmada é aplicada na próxima autorização. Como os bancos são independentes, uma revogação que ocorre depois da autorização inicial pode coincidir com uma transação de estoque em andamento.

Com o atalho `dc` do README e os três bancos de teste preparados pelo fluxo de integração:

```bash
dc config --quiet
dc build automotive-web
dc run --rm db-test --filter @platform/database migrate
dc run --rm db-test --filter @platform/database migrate
dc run --rm db-test exec sh -ec 'pnpm --filter @platform/api... build && pnpm --filter @platform/database inventory:test'
```

O roteiro valida o marcador do cluster e os bancos `_test` antes de inserir fixtures. Com a configuração autorizada e após o ensaio isolado, as migrations aditivas podem ser aplicadas no ambiente de desenvolvimento pelos comandos `dc run --rm db-tools --filter @platform/database migrate core` e `dc run --rm db-tools --filter @platform/database migrate automotive`. [Banco local](../architecture/DATABASE_OPERATIONS.md) · [Autenticação](../architecture/AUTHENTICATION.md)

## Painel compartilhado

`/automotive/vehicles` lista o estoque e preserva filtros e página na URL. `/automotive/vehicles/new` salva rascunhos. `/automotive/vehicles/{id}` apresenta ficha, ações e histórico. `/automotive/vehicles/{id}/edit` edita usando a revisão carregada. `/automotive/catalog/brands`, `/automotive/catalog/models` e `/automotive/catalog/features` gerenciam o catálogo.

O painel recebe as permissões do vínculo em `/auth/me` e `/auth/organizations`. A API verifica novamente sessão, organização, vínculo, permissão, origem e CSRF em cada operação pertinente. As consultas incluem identidade, organização, filtros e página na chave de cache. Ao trocar de organização, o painel cancela consultas antigas e descarta o cache de estoque. As mutações usam a organização que iniciou a operação.

| Função no painel | Permissão |
| --- | --- |
| Listar, abrir ficha e ver histórico | `automotive.vehicles.read` |
| Criar rascunho | `automotive.vehicles.create` |
| Editar | `automotive.vehicles.update` e leitura da ficha |
| Publicar ou ocultar | `automotive.vehicles.publish` |
| Reservar, voltar a disponível ou vender | `automotive.vehicles.status.manage` |
| Corrigir venda com justificativa | `automotive.vehicles.status.correct` |
| Arquivar | `automotive.vehicles.archive` |
| Consultar catálogos e seletores | `automotive.catalog.read` |
| Cadastrar, editar, reativar, desativar e importar o catálogo inicial | `automotive.catalog.manage` |

O formulário carrega modelos por marca e categoria. Motocicletas elétricas podem deixar a cilindrada em branco. A troca de categoria pede confirmação se houver campos vinculados a limpar. Criar marca, modelo ou equipamento no diálogo preserva os dados do veículo. Preços são convertidos com inteiros e vírgula decimal. O painel protege alterações em aberto contra navegação e troca de organização.

Em conflito, a ficha pede nova revisão da ação. O formulário mantém os campos digitados, mostra a revisão mais recente e oferece descarte ou reaplicação deliberada dos campos editados para conferência. O usuário precisa salvar outra vez. Publicar é uma ação separada e exige capa verificada cadastrada por um fluxo confiável de mídia.

O histórico usa `GET /admin/automotive/{organizationId}/vehicles/{id}/history` com a mesma permissão de leitura, paginação e escopo do veículo. Exibe estados, revisões, horário e justificativas. Os identificadores de atores permanecem na auditoria interna.

### Teste de navegador

Após preparar os bancos isolados conforme o README:

```bash
mkdir -p docs/screenshots/goal06b
dc --profile browser build auth-browser
dc --profile browser --profile test run --rm \
  -e INVENTORY_CHROMIUM=1 -e INVENTORY_SCREENSHOT_DIR=/screenshots \
  -v "$PWD/docs/screenshots/goal06b:/screenshots" auth-browser \
  exec sh -ec 'pnpm --filter @platform/api... build && pnpm --filter @platform/database inventory:test'
```

O ensaio usa a API, o proxy Vite, o Chromium e contas descartáveis no cluster `_test`. A capa de teste continua restrita ao ensaio de backend. [Capturas](../screenshots/goal06b/)


### Identificação e visibilidade

Ao escolher marca e modelo, o painel sugere um slug e um código interno de estoque. Ambos incluem um sufixo para distinguir veículos do mesmo modelo. O operador pode editar a sugestão antes de salvar o código ou publicar o slug. O limite de ano acompanha o ano UTC atual mais dois, mantendo a validação da relação entre fabricação e ano-modelo.

O endpoint público `GET /public/automotive/vehicles/options/brands` lista as marcas de veículos visíveis no catálogo da organização autorizada. O filtro público aceita categorias padronizadas de carroceria e reconhece grafias históricas comuns. O texto cadastrado permanece no painel, e a API pública retorna `null` no campo legado `bodyType`. No painel, ano de fabricação, ano-modelo, cor e carroceria usam seletores. Cor e carroceria também aceitam um valor personalizado em **Outro**. Reexibir um veículo oculto preserva sua situação comercial, inclusive vendido. A operação exige a permissão de publicar e o veículo precisa estar fora do arquivo.

## Presença, preparação e preços

Na ficha, abra **Apresentação e preparação**. Registre localização e liberação separadamente, data real de entrada, etapa, responsável, prazo e pendências. O filtro presencial exige presença confirmada, permissão afirmativa e veículo não vendido. Reservados mantêm seu rótulo. Uma previsão de chegada não confirma presença. Registre a transparência por item. Revise o texto público e as categorias das fotos antes de salvar.

Em **Recomendações e prévia**, confira o anúncio sem alterar as exigências da publicação. O histórico de preço passa a registrar mudanças a partir da atualização, com redução exibida só enquanto o preço atual corresponder à mudança elegível. Para custos, lançamentos e reversões consulte o [guia comercial](../GOAL_21_RELATORIO.md).
