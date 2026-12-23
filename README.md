# Automotive e Martial Arts

A [reorganização do painel da Shen Zhen Tao](docs/SHEN_ADMIN.md) documenta as 12 áreas, as 31 decisões, as migrations escolares 083 a 086, o check-in e a validação local em bancos isolados.

A expansão escolar local está documentada na [matriz do GOAL 20](docs/GOAL_20.md) e no [relatório de homologação](docs/GOAL_20_RELATORIO.md). A aplicação requer o ledger Martial Arts até a migration 078.

Monorepo pnpm/Turborepo para dois produtos independentes. Automotive mantém o site Guara Motors, catálogo público servido pela API e administração autenticada em Astro. As rotas públicas não mostram os veículos demonstrativos históricos. Sem `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID`, o estado é de estoque não configurado.

| Aplicação | Estado | Endereço local padrão |
| --- | --- | --- |
| `apps/automotive-web` | Astro/Node. Homepage, catálogo e detalhes SSR; login e rotas administrativas existentes. | `http://automotive.localhost:4321` |
| `apps/martial-arts-web` | Astro SSR, site público Shen Zhen Tao, loja e portal do aluno. | `http://localhost:4322` |
| `apps/admin` | Painel compartilhado React + Vite com sessão central, organizações e navegação por permissão. | `http://admin.localhost:5173` |
| `apps/api` | Fundação NestJS + Fastify, com liveness e readiness dos três bancos. | `http://localhost:3000/health` |

O site público Automotive usa **Stitch Refined**, aprovado para a Guara Motors. [Design system](docs/DESIGN_SYSTEM.md) · [Licenças](docs/ASSET_SOURCES.md) · [Capturas](docs/screenshots/)

## Guara Motors — Stitch Refined

Abra [a página principal](http://automotive.localhost:4321/) ou [Sobre](http://automotive.localhost:4321/sobre/). As rotas públicas usam o design aprovado com os dados da API. Os formulários do site conectado podem criar solicitações reais.

O site público usa o ClientRouter do Astro para navegar sem recarregar o documento. Para instalar a Guara Motors, use a opção de instalação do navegador em HTTPS ou em localhost. Após a primeira visita online, o service worker permite tentar novamente quando faltar conexão. Seu cache contém apenas a tela offline, o manifesto e os ícones. Estoque, preços, horários e envios precisam de rede.

O [guia visual e de movimento](apps/automotive-web/DESIGN.md) registra os tokens e as decisões. O teste isolado usa Chromium do Playwright e respostas locais. Em um workspace com dependências instaladas e Chromium disponível, execute `pnpm --filter @platform/automotive-web test:stitch`. A variável opcional `CHROMIUM_PATH` indica um executável alternativo. Defina `STITCH_CAPTURES` com o caminho absoluto da pasta de saída para incluir a matriz visual e as capturas com dados de teste.

## Bootstrap no WSL ou Linux

O host precisa de Git, Docker e Docker Compose. Use o filesystem Linux no WSL e confirme a integração do Docker Desktop com a distribuição. Node 26.13.1 e pnpm 10.34.9 ficam na imagem. PostgreSQL 18.7 é executado pelo Compose.

O bootstrap gera o `.env` local e os arquivos `.env.internal.*` com as senhas dos papéis internos quando os arquivos ainda não existem. Em um volume existente, preserve o `.env` original. Consulte `.env.example` para ajustes opcionais de portas e origens.

Execute `docker compose` na raiz para operar a stack. O Compose lê `.env` e carrega as senhas internas de cada serviço pelo arquivo correspondente. Se você ainda tem o antigo `.env.internal`, execute `bash infra/scripts/setup-local-env.sh` uma vez para separar as credenciais existentes. O projeto padrão é `meuprojeto`; PostgreSQL fica privado e as portas dos apps usam loopback. O bootstrap valida, migra e aguarda health sem rodar no startup nem apagar volumes:

```bash
bash infra/scripts/bootstrap-local.sh
docker compose ps
```

Para os comandos seguintes, defina o atalho da mesma stack. O script usa o mesmo projeto e a mesma configuração de desenvolvimento:

```bash
dc() { bash infra/scripts/compose-local.sh "$@"; }
```

A imagem de Automotive é compartilhada pelos quatro serviços. O banco responde apenas na rede Docker. As portas de aplicações são publicadas em loopback e podem ser trocadas pelas variáveis declaradas no exemplo. Ao alterar a porta Automotive, atualize também `APP_ORIGIN` e use essa origem exata no navegador.

## Operação diária

### Dados locais de demonstração

O seed sintético para o painel, Automotive, Martial Arts e portal pode ser pré-visualizado, aplicado com confirmação, verificado e limpo com proteção contra referências externas. Consulte os [comandos e cenários de demonstração](docs/DEMO_DATA.md). O arquivo de senhas local é `infra/demo-data/credentials.local.json` e não deve ser compartilhado.

Links sociais de um veículo podem ser associados pelo painel na ficha do veículo quando o usuário tem `automotive.vehicles.update`. Informe uma URL direta HTTPS de publicação `/p/` ou Reel `/reel/`, adicione um título opcional e use os controles de ordenação. A API normaliza query/fragmento, rejeita duplicatas e limita a 20 links. Eles só aparecem no detalhe público enquanto o veículo estiver publicado e visível. A migração Automotive 005 cria a tabela; aplique pelo procedimento normal do banco. Esse recurso não verifica a existência/autoria da publicação e não solicita dados ao Instagram.

```bash
dc up -d --wait automotive-web   # sobe também postgres
dc up -d --wait api              # após o primeiro build da imagem
dc logs -f automotive-web api
dc run --rm --no-deps automotive-web check
dc run --rm --no-deps automotive-web build
dc run --rm --no-deps automotive-web test
dc stop                          # preserva o volume PostgreSQL
```

Os comandos `check`, `build` e `test` executam os scripts pnpm/Turbo da raiz. O teste roda oito casos unitários Automotive, dois de cache do painel e smoke HTTP usando o build. Fontes são montadas apenas para leitura e observadas pelos servidores de desenvolvimento. Após alterar manifests, lockfile ou configs copiadas na imagem, use `dc build automotive-web` e `dc up -d --force-recreate --wait`. O cache BuildKit acelera reinstalações e a imagem única evita instalar dependências em cada serviço.

O serviço `postgres` usa o volume `automotive-pg` e hospeda os três bancos lógicos. Alterar as variáveis de inicialização após a criação do volume exige atualizar as credenciais pelo procedimento normal de PostgreSQL. Nenhuma migration roda no startup. [Operação de banco](docs/architecture/DATABASE_OPERATIONS.md)

Para aplicar a migration legada a um **banco local novo ou previamente verificado**, e provisionar uma conta por CLI interativo:

```bash
dc run --rm db-tools exec sh -ec 'DATABASE_URL="$LEGACY_DATABASE_URL" pnpm db:migrate'
dc run --rm db-tools --filter @platform/database provision
dc exec automotive-web pnpm admin:create
```

A senha administrativa é lida sem eco. O login está em `/admin/login`. A API administrativa legada continua em `/api/admin/login` e `/api/admin/logout`.

## E-mail transacional

O Compose de desenvolvimento inicia o [Mailpit](http://localhost:8025) com a API. A interface fica no loopback do host, com porta configurável por `MAILPIT_PORT`. O transporte usa HTTP na rede Docker, sem encaminhamento externo. As mensagens ficam no contêiner, com limites de 200 mensagens e um dia de retenção. Use apenas dados fictícios.

Para enviar uma prévia por negócio ao Mailpit, execute na raiz do projeto

```bash
bash infra/scripts/compose-local.sh up -d --wait mailpit api
bash infra/scripts/compose-local.sh exec -T api pnpm --filter @platform/api email:preview --mailpit
```

Sem `--mailpit`, o comando apenas imprime o lembrete. A prévia recusa envio externo. Na API, use `emailTransport("martialArts")` ou `emailTransport("automotive")` em `src/core/email/transport.ts` conforme o domínio do serviço. O método `send` exige destinatário, assunto e texto e retorna o identificador de aceitação pelo provedor. Isso não confirma entrega ao destinatário.

Para produção, configure exclusivamente no ambiente seguro da API `NODE_ENV=production`, `EMAIL_TRANSPORT=sendpulse`, `SENDPULSE_API_KEY` (chave estática) e remetentes autorizados em `AUTOMOTIVE_EMAIL_FROM` e `MARTIAL_ARTS_EMAIL_FROM`. A API usa o [envio transacional do SendPulse](https://sendpulse.com/integrations/api/smtp). Não coloque a chave no Compose local. O portal envia links de recuperação de senha por solicitação.

## Integração isolada

```bash
dc --profile test up -d --wait postgres-test
dc run --rm db-test db:migrate:test
dc run --rm db-test --filter @platform/database provision
dc run --rm db-test --filter @platform/database migrate
dc run --rm db-test --filter @platform/database test:integration
dc run --rm db-test exec sh -ec 'pnpm --filter @platform/automotive-web build && pnpm test:integration'
dc --profile test stop postgres-test
```

`postgres-test` usa tmpfs, rede isolada e credenciais próprias. Ao parar, seus dados são descartados. A integração legada confirma a origem, o nome e o marcador do banco antes de limpar fixtures. O teste Drizzle usa os três bancos `_test`. [Operação e restauração](docs/architecture/DATABASE_OPERATIONS.md)

## Automotive público

Astro renderiza `/`, `/veiculos/` e `/veiculos/[slug]/` a cada requisição. Configure `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` em `.env` com o UUID da organização Automotive autorizada. Essa seleção é independente do modo do login legado. Ausência ou UUID inválido exibe estoque não configurado. O site lê a API pela rede Docker e serve fotos WebP pela mesma origem. Preço, descrição, situação, destaque e fotos são reconsultados na próxima requisição, sem rebuild.

O catálogo oferece busca, categoria, marca, modelo, faixa de preço, situação, ordenação e paginação pela URL. A API preserva vendidos e reservados enquanto publicados. Detalhes privados e desconhecidos retornam 404 quando o estoque está configurado. Falha da API retorna 503. Dados demonstrativos ficam restritos às referências e testes.

O Compose local mantém `noindex, nofollow`. Uma origem HTTPS aprovada em `AUTOMOTIVE_PUBLIC_ORIGIN` configura canonical, Open Graph e breadcrumbs. O sitemap dinâmico fica desabilitado no Compose local. [Design system](docs/DESIGN_SYSTEM.md)

### Contato comercial e interessados

As informações comerciais são salvas por organização no painel em `http://admin.localhost:5173/automotive/settings`. O público lê a configuração atual na próxima requisição; não é necessário rebuild ou reinício. A equipe administra contatos em `/automotive/leads`. O envio só está disponível quando `interestEnabled` foi habilitado para a organização.

As migrations locais de contatos são aditivas e separadas por banco. Primeiro valide no cluster isolado `_test`; depois aplique explicitamente nos bancos locais:

```bash
dc run --rm db-test --filter @platform/database migrate core
dc run --rm db-test --filter @platform/database migrate automotive
dc run --rm db-tools --filter @platform/database migrate core
dc run --rm db-tools --filter @platform/database migrate automotive
```

As permissões comerciais e do Radar não são atribuídas aos papéis de estoque. Para gestão completa Automotive, o template dedicado `automotive_owner` inclui somente permissões Automotive, inclusive configurações, interessados, Radar, WhatsApp e notificações. Atribua-o apenas a uma pessoa autorizada; evite acrescentá-las ao papel compartilhado de gestor de estoque, pois isso amplia o acesso de todas as contas que o usam.

```bash
dc run --rm -it db-tools --filter @platform/database auth:provision automotive-role owner
```

Para uma conta já vinculada, use **Usuários e acessos** para trocar apenas o perfil dessa pessoa na empresa escolhida; a alteração é auditada e revoga a sessão desse vínculo. `automotive-role owner` prepara o template de forma idempotente, mas não atribui acesso. O formulário e o WhatsApp continuam sujeitos às configurações e controles próprios. O roteiro, política de privacidade, exportação e exclusão autorizada estão em [Contatos Automotive](docs/architecture/AUTOMOTIVE_CONTACTS.md). Contatos sintéticos não devem ser usados com visitantes reais.

### Primeiro veículo autorizado

Com `.env` configurado, execute `bash infra/scripts/bootstrap-local.sh`. O comando é repetível e usa o projeto `meuprojeto`. O Compose simples carrega as portas locais automaticamente.

Para uma organização nova autorizada, gere um UUID, guarde o valor em `ORG` e siga as perguntas da CLI. Para uma organização já existente, use seu UUID e pule o primeiro comando.

```bash
ORG=$(dc run --rm --no-deps -T --entrypoint node api -e 'console.log(crypto.randomUUID())')
dc run --rm db-tools --filter @platform/database auth:provision organization "$ORG" automotive
dc run --rm db-tools --filter @platform/database auth:provision inventory-role manager
dc run --rm db-tools --filter @platform/database auth:provision user "$ORG" automotive_inventory_manager
```

Preencha `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` com esse UUID em `.env` e execute `dc up -d --wait automotive-web`. Acesse o painel em `http://admin.localhost:5173/automotive/vehicles`, selecione a organização, cadastre marca e modelo se necessário e salve o rascunho. Complete os campos obrigatórios, envie fotos autorizadas, escolha a capa e publique. Confira o resultado em `http://automotive.localhost:4321/veiculos/`.

## Autenticação central

O painel compartilhado usa a autenticação central no host `admin.localhost`. O painel Automotive em Astro mantém o modo inicial `legacy`. O modo `core` usa uma organização Automotive previamente autorizada, cookies no host dedicado `automotive.localhost` e credenciais em `platform_core`. O guia descreve a CLI segura, o ensaio em bancos `_test`, os critérios de corte e o rollback. [Autenticação](docs/architecture/AUTHENTICATION.md)

## Painel compartilhado

Os gráficos das visões gerais usam Chart.js. Para atualizar uma instalação local anterior à inclusão da biblioteca, execute `bash infra/scripts/compose-local.sh build automotive-web` para reconstruir a imagem de desenvolvimento compartilhada e `bash infra/scripts/compose-local.sh up -d --no-deps admin` para carregar o painel atualizado.

O sino mostra categorias com novidades da empresa ativa, conforme as permissões do administrador. O painel consulta `GET /admin/automotive/:organizationId/notifications` ou `GET /admin/martial-arts/:organizationId/dashboard/notifications` ao abrir o sino e a cada minuto com a aba ativa. A leitura fica salva neste navegador por usuário e empresa. Abrir uma categoria leva à fila correspondente e mantém as solicitações pendentes até o atendimento. Não há envio externo.

O bootstrap local gera `AUTH_SECRET` e `ADMIN_AUTH_BRIDGE_KEY` para novas instalações. Para subir o painel separadamente em um ambiente já configurado:

```bash
dc build automotive-web
dc up -d --wait admin
```

Acesse `http://admin.localhost:5173`. Se trocar `ADMIN_PORT`, use a nova porta nesse mesmo host. O proxy local encaminha as rotas de sessão à API pela rede Docker. Use somente a CLI interativa para provisionar organizações e contas autorizadas. O guia de autenticação descreve a autorização, o ensaio em bancos `_test` e o corte operacional pendente do painel legado. [Autenticação](docs/architecture/AUTHENTICATION.md) · [Design administrativo](docs/ADMIN_DESIGN_SYSTEM.md)

O painel abre diretamente o módulo ativo. Sem seleção anterior, usa o destino autorizado da URL ou o primeiro módulo disponível. Para alternar, use o seletor no cabeçalho. Em telas pequenas, abra **Mais** para pesquisar e acessar todas as páginas permitidas.

### Cadastro de aluno

Em **Alunos e responsáveis**, selecione **Novo aluno**. O cadastro permite seguir sem responsável, escolher uma pessoa cadastrada ou incluir uma nova. Contato autorizado e responsabilidade financeira são opções independentes, desmarcadas por padrão. Após a confirmação, é possível abrir a ficha ou iniciar outro cadastro.

O endpoint `POST /admin/martial-arts/{organizationId}/students` aceita os campos opcionais `guardian`, `emergencyContact` e `observations`. Em `guardian.person`, envie apenas `guardianId` ou os dados de criação da pessoa. Consulte o OpenAPI para o contrato. A API valida permissões por campo e salva aluno, dados privados, responsável, vínculo e auditoria em uma transação no banco da escola. As rotas de edição permanecem independentes.

### Usuários e acessos

**Usuários e acessos** está disponível apenas para administradores da plataforma. Provisione a conta administrativa inicial com `dc run --rm db-tools --filter @platform/database auth:provision user "$ORG" member --platform-admin` em um terminal privado. Escolha uma organização existente e use uma conta dedicada para gestão.

Na tela, selecione a empresa. Você pode criar uma conta com senha inicial, vincular uma conta existente pelo e-mail, trocar o perfil e desativar ou reativar o acesso à empresa. Para conceder acesso aos dois módulos, crie a conta em uma empresa e vincule o mesmo e-mail na outra. As alterações são auditadas e mudanças no vínculo revogam sessões que utilizam aquele acesso.

No Automotive, os perfis de estoque existentes permanecem restritos às tarefas operacionais. Para proprietários com acesso a todos os módulos Automotive, use `automotive-role owner`; não concede acesso a Martial Arts ou à plataforma. No Martial Arts, continuam disponíveis os perfis escolares (`school-role owner|staff|instructor|finance`); o template owner inclui acesso à loja e não concede essas permissões a instrutores. A atualização de templates é aditiva e idempotente, não atribui papéis por si só e papéis são globais; confira os vínculos antes de ampliar um perfil compartilhado. O histórico do veículo mostra a ação, a data e quem a realizou. [Decisão de gestão de acessos](docs/decisions/panel-access-management.md)

Para repetir o ensaio completo de autenticação e gravar as capturas, prepare os bancos isolados conforme a seção de integração e rode:

```bash
mkdir -p docs/screenshots/goal05
dc --profile browser --profile test build auth-browser
dc --profile browser --profile test run --rm -v "$PWD/docs/screenshots/goal05:/screenshots" -e ADMIN_SCREENSHOT_DIR=/screenshots auth-browser
```

## Estoque Automotive

A API NestJS tem estoque por organização, catálogos editáveis, histórico e consultas públicas por organização e slug. No ambiente local, consulte `http://localhost:3000/openapi.json`. A publicação exige uma referência de capa verificada. O painel administrativo usa essa API. O catálogo Astro consulta o estoque publicado dessa API. [Requisitos, contratos e ensaio isolado](docs/requirements/AUTOMOTIVE_INVENTORY.md)

### Gerenciar estoque pelo painel

Abra `http://admin.localhost:5173/automotive/vehicles` e selecione a organização autorizada. O painel mostra estoque, catálogos e ações conforme o papel aprovado. A capa verificada continua sendo obrigatória para publicar.

Use o provisionador interativo para uma conta autorizada em uma organização Automotive existente. Escolha somente o papel aprovado para a pessoa.

```bash
dc run --rm db-tools --filter @platform/database auth:provision inventory-role manager
dc run --rm db-tools --filter @platform/database auth:provision user "$ORG" automotive_inventory_manager
```

`reader` concede leitura de estoque e catálogo, `manager` inclui gestão operacional e `supervisor` inclui correção de venda. Use o mesmo sufixo nos dois comandos. A criação do papel preserva as atribuições existentes e o provisionador de usuário solicita a senha em terminal privado. [Fluxos, permissões e testes](docs/requirements/AUTOMOTIVE_INVENTORY.md#painel-compartilhado)

## Configuração e etapas futuras

`APP_ORIGIN` é a origem usada pelo navegador. `APP_SECRET`, as URLs de banco e credenciais PostgreSQL são exclusivos do lado servidor. Nenhum segredo usa prefixos públicos de Astro ou Vite. Para este ambiente, `DATABASE_SSL=disable` é compatível com a rede local. O código legado exige HTTPS para `APP_ORIGIN` e SSL PostgreSQL validado em produção.

O Dockerfile separa toolchain, dependências, desenvolvimento e build. Drizzle e os três bancos lógicos funcionam localmente. A autenticação central NestJS é opt-in e preserva rollback para o Astro legado. Produção e deploy seguem o roadmap. HTML, CSS, JS e assets legados permanecem na raiz. [Plano](docs/architecture/MIGRATION_PLAN.md) · [Roadmap](docs/roadmap/ROADMAP.md)

A galeria de fotos do estoque usa armazenamento local no volume de mídia da API. Consulte os limites, o relatório de integridade e o procedimento de backup no [guia de mídia](docs/architecture/MEDIA_STORAGE.md).

### Martial Arts e Adminer local

O [site público](http://localhost:4322/) usa a referência Stitch Tradição contemporânea. O painel em `http://admin.localhost:5173/martial-arts` mantém a Direção 3. As rotas públicas são `/`, `/sobre/`, `/modalidades/`, `/modalidades/[slug]/`, `/professores/`, `/horarios/`, `/eventos/`, `/galeria/`, `/videos/`, `/loja/`, `/loja/[slug]/`, `/loja/carrinho/` e `/contato/`. O site Astro busca conteúdo publicado na API a cada requisição, sem rebuild. Configure `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` em `.env` com o UUID explicitamente autorizado; o site nunca escolhe uma organização automaticamente. Sem UUID válido, exibe estado não configurado. A aula experimental só aparece quando habilitada nas configurações escolares.

Os [perfis públicos e álbuns](docs/requirements/MARTIAL_ARTS_MANAGEMENT.md#perfis-públicos-e-álbuns) utilizam a migração aditiva `martial-arts/069_school_profiles.sql`. Aplique as migrações do domínio antes de atualizar a API com `bash infra/scripts/compose-local.sh run --rm -T db-tools --filter @platform/database migrate martial-arts` no ambiente local.

A [central de eventos](http://localhost:4322/eventos/) requer a migração `martial-arts/068_event_publication.sql`. Após atualizar as dependências do frontend, publique o evento e habilite a divulgação no site pelo painel. Consulte as [regras de divulgação](docs/requirements/MARTIAL_ARTS_MANAGEMENT.md#divulgação-de-eventos).

O site público usa o ClientRouter do Astro. O modo instalável exige HTTPS ou localhost e mantém apenas a tela sem conexão, o manifesto e os ícones em cache. Os dados publicados e os formulários dependem da rede. Eventos mostra os vídeos públicos da categoria correspondente. Veja [o guia da escola](docs/design/MARTIAL_ARTS_DIRECTIONS.md).

Depois de `pnpm --filter @platform/martial-arts-web build`, rode `pnpm --filter @platform/martial-arts-web exec node scripts/test-public-browser.mjs` para o estado sem organização e `pnpm --filter @platform/martial-arts-web exec node scripts/test-tradition.mjs` para a API simulada em loopback. Os scripts usam o Playwright Core do ambiente de navegador. É possível ajustar `BROWSER_PACKAGE` para o caminho absoluto de um package.json que resolva playwright-core, `CHROMIUM_PATH` para o executável e `SCHOOL_TEST_PORT` para uma porta local livre.

A [carteirinha do aluno](docs/architecture/student-pass.md) usa código de oito caracteres e QR Code. A consulta pública fica em `/carteirinha/`. Aplique as migrations de Martial Arts até a 066 e configure `MARTIAL_ARTS_APP_ORIGIN` antes de gerar PDFs para uso externo.

As graduações oficiais da Shen Zhen Tao usam a migration `martial-arts/067_official_belts.sql` e o comando local `provision:belts`. Consulte o [guia de gestão acadêmica](docs/requirements/MARTIAL_ARTS_MANAGEMENT.md) antes de provisionar a escola configurada.

O Portal do aluno fica em `/portal/`, com login em `/portal/login/`. A opção **Esqueci minha senha** envia links para o endereço conferido pela secretaria no convite ativado ou já confirmado anteriormente. Aplique também a migration `core/021_portal_email_recovery.sql`. Convites e recuperação assistida continuam disponíveis no Admin. A migration `core/012_student_portal_auth.sql` deve estar aplicada e o papel escolar precisa da permissão `martial_arts.portal.manage`. Consulte o [guia operacional do portal](docs/requirements/MARTIAL_ARTS_PORTAL.md) antes de habilitar o acesso.

As migrations de gestão Martial Arts são aditivas. Valide-as primeiro no PostgreSQL de teste e depois aplique-as localmente:

```bash
dc --profile test run --rm \
  -v "$PWD/packages/database/migrations:/workspace/packages/database/migrations:ro" \
  db-test --filter @platform/database migrate core
dc --profile test run --rm \
  -v "$PWD/packages/database/migrations:/workspace/packages/database/migrations:ro" \
  db-test --filter @platform/database migrate martial-arts
dc --profile tools run --rm \
  -v "$PWD/packages/database/migrations:/workspace/packages/database/migrations:ro" \
  db-tools --filter @platform/database migrate core
dc --profile tools run --rm \
  -v "$PWD/packages/database/migrations:/workspace/packages/database/migrations:ro" \
  db-tools --filter @platform/database migrate martial-arts
```

O ajuste de redes sociais múltiplas usa a migration aditiva `martial-arts/026_school_social_links.sql`; inclua-a na validação `_test` e na aplicação local pelo mesmo comando acima antes de salvar novas configurações.

Nenhuma organização, conta, aluno ou conteúdo é criado automaticamente. Para uma escola local aprovada, use um UUID escolhido pelo operador e o provisionador interativo, que solicita o nome e a senha sem ecoá-la:

```bash
read -rp "UUID da organização aprovada: " SCHOOL_ORG_UUID
dc run --rm db-tools --filter @platform/database auth:provision organization "$SCHOOL_ORG_UUID" martial_arts
dc run --rm db-tools --filter @platform/database auth:provision school-role owner
dc run --rm db-tools --filter @platform/database auth:provision user "$SCHOOL_ORG_UUID" martial_arts_owner
```

GOAL 11.1 acrescenta as migrations `014_family_discounts.sql` e `015_family_group_fk_cleanup.sql`. O mesmo procedimento de migration acima as valida primeiro em `martial_arts_test`, depois as aplica ao banco local existente sem reinicializá-lo.

```bash
dc --profile tools run --rm \
  -v "$PWD/packages/database/migrations:/workspace/packages/database/migrations:ro" \
  db-tools --filter @platform/database migrate martial-arts
```

No Admin, abra `/martial-arts/finance` e a seção **Grupos familiares**. Administradores precisam das permissões de leitura/gestão de cobranças e alunos correspondentes; os templates de papel não recebem permissões novas automaticamente. Crie o grupo, escolha integrantes, deixe o desconto desativado até a escola decidir o percentual e os critérios e use **Prévia** antes de gerar cobranças futuras. Alterações não recalculam cobranças existentes. O desconto manual individual justificado prevalece sobre o familiar, sem composição.

Integração focada em banco isolado, após preparar migrations de `core` e `martial-arts`:

```bash
dc --profile test run --rm \
  -v "$PWD/apps/api/scripts:/workspace/apps/api/scripts:ro" \
  -v "$PWD/apps/api/src:/workspace/apps/api/src:ro" \
  db-test sh -ec 'cd /workspace/apps/api; export NODE_ENV=test PLATFORM_DB_CLUSTER=test; node --import tsx scripts/test-school-family-discounts.mjs'
```

Depois configure `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` com o mesmo UUID em `.env`, inicie a stack com `dc up -d --wait` e entre em `http://admin.localhost:5173`. Atribuir o papel `owner` na criação da conta é uma ação explícita. Para os demais templates, execute individualmente `auth:provision school-role staff`, `auth:provision school-role instructor` ou `auth:provision school-role finance`, e então atribua o papel correspondente ao criar uma conta autorizada. O papel de instrutor só concede presença nas turmas às quais seu cadastro está associado. Não conceda papéis a contas reais sem autorização.

No painel, comece em `/martial-arts/settings`, configure e publique os dados aprovados, crie modalidades e professores, e publique apenas imagens cujo uso tenha sido autorizado. Cadastre alunos e responsáveis, turmas e matrículas; sessões realizadas são abertas em Presenças. A mesma tela permite registrar cancelamento, remarcação e professor substituto ligados a um horário semanal; exceções das turmas públicas aparecem em Horários por requisição. O histórico por turma mostra totais de presença, atraso, ausência, justificativa e pendência no intervalo escolhido. Graduações, exames e financeiro têm telas próprias; promoções podem referenciar exame aprovado do mesmo aluno e modalidade. Consultas de aula experimental aparecem em Aulas experimentais. Alunos, responsáveis, presenças, exames e dados financeiros ficam privados na API administrativa. Política de retenção e correção/exclusão autorizada ainda requer decisão formal da escola antes de uso operacional. O estado atual e os limites estão em [requisitos Martial Arts](docs/requirements/MARTIAL_ARTS_MANAGEMENT.md).

As integrações da gestão usam PostgreSQL isolado `_test` e não são executadas pelo alvo de testes unitários. Após preparar as migrations de teste pelo procedimento acima, rode as integrações escolares sequencialmente:

```bash
dc --profile test run --rm \
  -v "$PWD/apps/api/scripts:/workspace/apps/api/scripts:ro" \
  -v "$PWD/apps/api/src:/workspace/apps/api/src:ro" \
  db-test sh -ec 'cd /workspace/apps/api; export NODE_ENV=test PLATFORM_DB_CLUSTER=test; for file in scripts/test-school-*.mjs; do node --import tsx "$file"; done'
dc --profile browser --profile test build auth-browser
mkdir -p docs/screenshots/goal10
dc --profile browser --profile test run --rm -v "$PWD/docs/screenshots/goal10:/screenshots" -e MARTIAL_ARTS_SCREENSHOT_DIR=/screenshots --entrypoint sh auth-browser -ec 'cd /workspace/apps/martial-arts-web && pnpm build && node scripts/test-public-browser.mjs'
```

O roteiro Chromium do site escolar verifica estado não configurado, noindex, foco e overflow nas quatro larguras e salva capturas de homepage, horários e contato. O E2E autenticado `pnpm --filter @platform/database auth:test` também cobre administração escolar em PostgreSQL `_test`, incluindo conteúdo, matrícula, presença, exames, financeiro e mídia.

O site permanece `noindex,nofollow`. `MARTIAL_ARTS_PUBLIC_ORIGIN`, opcional e vazio localmente, aceita somente origem HTTPS para URLs canônicas e Open Graph. `src/content/seo.ts` mantém a lista de rotas elegíveis para um futuro sitemap; nenhum sitemap ou indexação é publicado automaticamente. A aprovação de origem, conteúdo e política de indexação é necessária antes de habilitá-los.

O Adminer local abre em `http://localhost:8080`. Escolha **PostgreSQL**, servidor `postgres`, usuário `automotive` (ou `POSTGRES_USER`, se for personalizado) e a senha de `POSTGRES_PASSWORD` no `.env`. Use esse mesmo login para `platform_core`, `automotive` e `martial_arts`. O bootstrap configura `platform` como schema inicial desse login. Em uma stack já iniciada, execute `bash infra/scripts/configure-local-adminer.sh` e entre novamente no Adminer. No Automotive, as tabelas legadas continuam no schema `public`. O login é administrativo e o Adminer fica disponível apenas em loopback.

## Auditoria final e limites

O registro de evidências do GOAL 11, a matriz por módulo, os comandos e as pendências estão em [aceite final local](docs/qa/FINAL_ACCEPTANCE.md). Para repetir as verificações, prepare primeiro `postgres-test` e aplique `db:migrate:test`, provisionamento e migrations de `core`, `automotive` e `martial-arts` conforme a seção [Integração isolada](#integração-isolada). `dc --profile test --profile browser run --rm auth-browser` executa Chromium e `auth:test`; para o teste de inventário, rode `dc --profile test --profile browser run --rm --entrypoint sh auth-browser -ec 'pnpm build && pnpm --filter @platform/database inventory:test'`. A instalação congelada ocorre na construção Docker com `pnpm install --frozen-lockfile`. Os scripts PostgreSQL da API exigem as montagens somente de leitura da seção Martial Arts.

GOAL 11.1 implementa grupos e descontos familiares opcionais para cobranças futuras. O aceite funcional local Martial Arts foi reavaliado; consulte a [matriz de aceite](docs/qa/FINAL_ACCEPTANCE.md). Produção permanece não aprovada: ainda faltam decisões da escola sobre retenção/exclusão de dados, contato de privacidade, avisos e autorização de fotografias. Não há origem pública nem infraestrutura de produção configuradas.

### Loja Martial Arts

A loja local fica em `/martial-arts/store` no painel e em `/loja/` no site da escola. Associe produtos às modalidades para oferecer esse filtro na vitrine. Pedidos são solicitações de retirada; aluno e cliente não precisam de conta. E-mail é opcional e o sistema ainda não dispara mensagens. Consulte o [guia da loja](docs/requirements/MARTIAL_ARTS_STORE.md) para pedidos e consultas de disponibilidade.

Financeiro, planos, acompanhamento de graduações e avaliações iniciais são descritos no [guia de gestão Martial Arts](docs/requirements/MARTIAL_ARTS_MANAGEMENT.md). A coleta pública de avaliações depende de política explícita, chave configurada e permissões específicas.

### Automotive: expansão comercial e vídeos

O fluxo de vídeos, depoimentos, próximas chegadas, agendamento de visitas e promoção institucional está descrito em [Expansão comercial Automotive](docs/requirements/AUTOMOTIVE_COMMERCIAL_EXPANSION.md). O worker `video-worker` processa MP4 no Compose local; conteúdo e promoções começam privados/desativados até autorização e publicação explícitas. Não remova o volume de mídia.

### Prévia visual no GitHub Pages

O workflow **Prévia visual no GitHub Pages** publica uma galeria estática com capturas selecionadas da Guara Motors e da Shen Zhen Tao. A galeria abre as versões desktop e celular, nos temas claro e escuro. Ela não executa os servidores Astro, a API, o catálogo dinâmico, os formulários ou o Portal.

1. Inclua o workflow, o script e as capturas referenciadas na branch padrão.
2. Em **Settings → Pages → Build and deployment → Source**, selecione **GitHub Actions**.
3. Em **Actions → Prévia visual no GitHub Pages**, clique em **Run workflow**. O endereço aparece na etapa de publicação.

O workflow é manual e publica apenas os arquivos gerados pela lista explícita de capturas. O GitHub Pages é público para quem tiver o endereço quando o repositório usa publicação pública. Revise as imagens antes de executar a publicação.

Para gerar e abrir a mesma galeria localmente, use um diretório de saída novo:

```bash
python3 infra/scripts/build-pages-preview.py /tmp/guara-pages-preview
python3 -m http.server 8088 --bind 127.0.0.1 --directory /tmp/guara-pages-preview
```

Acesse `http://127.0.0.1:8088/`. A hospedagem da aplicação completa segue a arquitetura Docker do projeto.

### Biblioteca de treinamento da Shen Zhen

Após as migrations Core 022 e Martial Arts 070, abra [Conteúdos de treinamento](http://admin.localhost:5173/martial-arts/training-library) com uma conta autorizada. Configure a política financeira e habilite o acesso dos alunos em uma segunda gravação. Crie uma categoria, selecione a modalidade, graduação e turmas existentes, anexe arquivos autorizados ao rascunho e confira a prévia antes de publicar. Mantenha os workers de vídeo e PDF disponíveis para processar os arquivos.

No [Portal do Aluno](http://localhost:4322/portal/), abra **Minha graduação → Técnicas e rotinas**. Com uma matrícula elegível, reproduza e pause o vídeo, feche e reabra o material para verificar a retomada. Consulte as [permissões e políticas da escola](docs/requirements/MARTIAL_ARTS_MANAGEMENT.md).

### Currículos e avaliação técnica

No painel, abra [Treinamento → Currículos](http://admin.localhost:5173/martial-arts/curricula). O [guia do GOAL 19C](docs/requirements/MARTIAL_ARTS_CURRICULUM.md) descreve a publicação, o acompanhamento por turma e a liberação para exame. A versão local exige as migrations Martial Arts 071 a 073.

## Guara Motors · operação comercial local

Consulte a [matriz de escopo](docs/GOAL_21.md) e o [roteiro de operação e testes](docs/GOAL_21_RELATORIO.md). As migrations Core 023 e Automotive 020–021 precisam estar presentes antes de iniciar a API atualizada. Elas não atribuem permissões aos vendedores. A troca e a janela de novidades dependem de ativação em Estoque. A garagem no navegador contém listas pessoais. A presença física é registrada na ficha administrativa.
