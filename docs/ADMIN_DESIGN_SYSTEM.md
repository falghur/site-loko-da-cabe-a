# Design system da administração

## GOAL 20 · Artes marciais

A busca do cabeçalho abre com Ctrl+K ou ⌘K. Atalhos, densidade e última página ficam no navegador, por conta e organização. As rotas disponíveis continuam subordinadas à sessão. Em Financeiro, a revisão acontece em gaveta, com parâmetros comuns antes dos ajustes individuais e total no botão de confirmação. Os quatro atalhos de período formam duas colunas nas telas estreitas. O editor de conteúdo usa as mesmas superfícies, estados e controles do painel. A prévia é do bloco editorial, não representa o site inteiro.

Ver [capturas de homologação](GOAL_20_RELATORIO.md).

O painel usa a estrutura de navegação do portal do aluno e a paleta do negócio selecionado. A [Guara Motors](../apps/automotive-web/DESIGN.md) usa azul e cinzas frios. A [Shen Zhen Tao](../apps/martial-arts-web/src/styles/portal-sports.css) usa vermelho e cinzas neutros, também na entrada sem módulo definido. O modo escuro usa fundo grafite nos dois casos. O azul dos links fica mais claro para manter contraste sobre os cartões.

As referências de composição foram o formulário de login simples e os padrões de sidebar agrupada e recolhível do shadcn/ui. Foram consultados os recursos de design e ferramentas disponíveis. Huashu Design estava indisponível. [Direção 2](DESIGN_SYSTEM.md) · [Login](https://ui.shadcn.com/blocks/login) · [Sidebar](https://ui.shadcn.com/blocks/sidebar)

## Área de trabalho

Em `apps/admin/src/styles/workspace.css`, os dois módulos usam o mesmo espaçamento para cabeçalhos, campos, filtros, ações, diálogos e paginação. As cores vêm do tema ativo. Até 767 px, as tabelas de `SchoolTable` exibem cada registro como cartão com rótulos derivados das colunas, mantendo uma única instância dos controles. Ações e campos interativos ocupam a largura do cartão.

Em graduações, a faixa sugere nome e cor. Vermelha 1 e Vermelha 2 usam tons distintos. A opção Duan sugere o nome a partir do número inteiro positivo e envia a cor nula. O número faz parte do nome editável, sem campo adicional no banco. Quando há um nome manual, o usuário decide se aplica a sugestão.

### Conquistas e formulários contextuais

Use `Modal drawer` para criar e editar registros a partir de uma lista. Ao editar, carregue os valores e vínculos atuais. Cancelar descarta o rascunho e mantém a lista. Reserve diálogos curtos para confirmações. O painel entra pela direita e pode ser fechado pelo botão, por Escape ou arrastando o cabeçalho para a direita. Preserve a rolagem vertical e respeite `prefers-reduced-motion`.

O painel lateral de criação e edição mantém o catálogo e os filtros no lugar. Em telas pequenas, ocupa a largura disponível. Os seis ícones são opções de rádio com nome, ilustração e foco visível. A prévia combina o nome com o símbolo textual usado pelo portal do aluno. Se esses símbolos mudarem em `PortalApp.tsx`, revisar a prévia em `achievements.tsx`. A correção de um reconhecimento manual usa um diálogo curto. Os erros aparecem dentro do formulário aberto.

Para painéis em abas, use `SchoolTabPanel` com os blocos como filhos diretos. Cabeçalhos, filtros e grupos de campos usam as regras de espaçamento em `workspace.css`.

### Seleção e cadastro

As caixas de seleção do painel recebem aparência de interruptor e mantêm o controle HTML nativo, inclusive nos formulários e na navegação por teclado. Para cores forçadas, preserve o controle do sistema. A busca de alunos usa o filtro da API em listas paginadas e filtra localmente as opções completas já autorizadas. Seleções múltiplas preservam os itens fora do filtro.

O cadastro de aluno oferece vínculo opcional no próprio formulário. Exiba a confirmação em um segundo diálogo somente após a conclusão da transação. Em caso de falha, mantenha os campos preenchidos.

## Tokens e componentes

Os tokens vivem em `apps/admin/src/styles/admin.css`. `--background`, `--surface`, `--muted`, `--foreground` e `--muted-foreground` definem contraste e hierarquia. `--border` separa regiões e `--control-border` delimita campos. `--primary` e `--primary-foreground` formam o par de ação. `--destructive`, `--destructive-surface` e `--status-active` sinalizam estados. Tipografia, foco, espaçamento, raio, sombra e duração têm tokens próprios.

Tailwind organiza espaçamento e layout. Botão, campo, painel e feedback seguem convenções de composição do shadcn/ui. O dropdown de conta usa Radix e a iconografia é Lucide. O drawer usa diálogo nativo com título, Escape e retorno de foco. Campos têm rótulos, controles têm pelo menos 44 px e os estados anunciam carregamento e erro. As transições decorativas obedecem a `prefers-reduced-motion`.

O tema claro é o padrão. A chave `admin-theme` é a preferência visual persistida. A largura da barra lateral e os grupos abertos são preferências locais do navegador.

## Navegação e organizações

Na raiz, o painel abre diretamente o módulo da sessão. Sem módulo selecionado, prioriza o destino autorizado da URL e depois o primeiro módulo disponível. A troca no cabeçalho passa pela API. A barra lateral permanece à vista com rolagem independente e controle de recolhimento ao lado da marca. A busca aceita termos sem acentos. Abaixo de 768 px, os atalhos autorizados aparecem na barra inferior e **Mais** abre o menu completo.

O seletor e a navegação podem exibir o símbolo institucional conforme a organização e o tema, por meio do mapeamento explícito em `apps/admin/src/app/organization-branding.ts`. Guara Motors e Shen Zhen Tao (incluindo os aliases locais Automotive Smoke e Martial Arts Smoke) usam seus próprios arquivos em `apps/admin/public/branding/`. Antes da seleção e para nomes não mapeados, permanece o símbolo genérico da plataforma. Esse mapeamento é apenas apresentação; não altera seleção, autorização ou isolamento entre organizações. Os originais e transformações estão documentados em [`GOAL_18A_BRAND_IDENTITY.md`](qa/GOAL_18A_BRAND_IDENTITY.md).

## Sessão e cache

O cliente tipado valida as respostas com Zod e usa TanStack Query para a sessão. O navegador envia cookies somente à sua origem. O CSRF fica na memória e acompanha as mutações. A sessão é revalidada ao retornar à aba e a cada 30 segundos. Ao trocar organização, o painel suspende o conteúdo até confirmar a nova sessão e descarta consultas de dados. Logout cancela consultas e substitui a sessão em cache pelo estado anônimo. A chave das consultas de domínio futuras deve incluir usuário e organização.

O proxy local atende o painel em `http://admin.localhost:5173`. A ponte Astro Automotive usa seu host reservado quando o modo central é ensaiado. [Autenticação e provisionamento](architecture/AUTHENTICATION.md)

## Evidência visual

O roteiro Chromium cobre 375, 768, 1024 e 1440 px. Capturas usam contas descartáveis e nomes de fixture. [Capturas do GOAL 05](screenshots/goal05/)

## Estoque Automotive

A listagem usa tabela compacta no desktop e cartões em larguras menores. Preço, situação comercial e publicação têm rótulos legíveis nos dois temas. Busca, ordenação e paginação são executadas no servidor. A URL preserva os filtros e a página. A contagem indica os registros da página atual.

O formulário separa identificação, especificações, dados comerciais, equipamentos, descrição, campos privados e requisitos de publicação. Os seletores combinam busca paginada com controles nativos. Diálogos nativos confirmam ações, recebem foco e devolvem o foco ao acionador. O formulário conserva os campos após erros de rede ou validação. Trocando a categoria com valores dependentes, o painel pede confirmação antes de limpar esses valores. [Referência de tabelas paginadas](https://tanstack.com/table/v8/docs/guide/pagination) · [Padrões shadcn/ui](https://ui.shadcn.com/docs/components/data-table)

Huashu Design, Context7, shadcn/ui MCP e Playwright MCP estavam indisponíveis na sessão. A validação visual usa Chromium e Playwright pelo perfil Docker existente. [Capturas do GOAL 06B](screenshots/goal06b/)

A galeria na ficha e na edição usa miniaturas em grade e os tokens existentes. A ordenação aceita arraste ou os botões Subir e Descer. O progresso do envio é anunciado por arquivo. A remoção pede confirmação em diálogo nativo.

## Base compartilhada A+ (GOAL 17A.2)

O painel usa os tokens de `admin.css` e `foundation.css`. A composição da navegação fica em `navigation.css`. A fonte Plus Jakarta Sans foi copiada dos recursos locais do portal, com licença SIL OFL em `apps/admin/src/styles/fonts/jakarta-LICENSE.txt`. DejaVu Sans permanece como alternativa.

A barra superior contém o seletor de organização, tema e conta. Os menus agrupam links já autorizados por contexto. O navegador salva o tema, o estado compacto da barra lateral e as preferências dos grupos por organização. O mesmo menu aparece no diálogo móvel, que fecha ao navegar. Cada página operacional mantém seus títulos e ações dentro do conteúdo.

Para formulários da escola, use `school-page`, `school-panel`, `school-form-grid` e `school-form-wide`. Os componentes existentes `Button`, `Feedback`, `Loading` e as tabelas de domínio continuam disponíveis. Use a ação primária para a próxima operação da tela e a cor de ação destrutiva para remoção. A prioridade da tabela muda com os cartões existentes do estoque no celular. Os exemplos de implementação são o painel da escola, as rotinas e o estoque Automotive.

## Administração Guara Motors

Use as superfícies, tipografia, navegação e temas da fundação A+. No Radar, a navegação por links separa visão operacional, interesses, fila e WhatsApp. Cada interesse abre seus critérios, consentimento, verificação, correspondências e ações existentes. A configuração WhatsApp separa disponibilidade da integração, permissão de envio no servidor e parada de emergência.

No cadastro de veículo, os atalhos levam às seções do mesmo formulário. A edição mantém as regras e os atalhos alcançam fotos e publicação sem ocultar campos com erros. No estoque, a miniatura tem tamanho estável mesmo quando o veículo está sem foto. Preços usam números tabulares.

## Aplicação acadêmica e financeira — GOAL 17E.1

As telas acadêmicas reutilizam PageHeading, painéis, tabelas com rolagem interna e os tokens Contemporary Tradition, em claro e escuro. Modalidades e Professores também usam o cabeçalho compartilhado. A ficha do aluno organiza informações em seções e oferece acesso contextual às cobranças condicionado à permissão existente. O financeiro mantém valores históricos e saldo calculado no servidor; o detalhe da cobrança apresenta o resumo financeiro, o histórico e os pagamentos autorizados em um painel compacto. O formulário do aluno empilha rótulos e controles em mobile. Os fluxos locais e a integração isolada foram validados; o aceite técnico está concluído. Capturas representativas: `screenshots/goal17e1/`. A aprovação visual final permanece com a usuária.

## Treinamento, evolução e eventos — GOAL 17E.2

A biblioteca separa materiais, acesso/mensalidades e categorias em abas; filtros e estados distinguem os materiais privados e seus públicos autorizados. O editor de rotina agrupa escopo, público e exercícios ordenados, mantendo prévia, referências privadas e estados de publicação. Avaliações separam modelos e avaliação individual por modalidade; conquistas separam catálogo e reconhecimento oficial. Eventos e certificados usam seções distintas para listagem, inscrições, modelos, emissão e histórico. Os componentes `PageHeading`, `SchoolTabs`, `SchoolStatus`, `SchoolTable`, `school-panel` e os tokens da Direção 3 sustentam claro, escuro e layout móvel. As regras e endpoints existentes não foram alterados. Chromium autenticado local verificou abas, formulários, filtros e 36 combinações de viewport/tema sem overflow; as evidências estão em `screenshots/goal17e2/`. Huashu Design não estava disponível; a direção aprovada foi mantida. A aprovação visual final permanece com a usuária.

## Loja, comunicação e conteúdo institucional — GOAL 17E.3

As telas restantes de Martial Arts usam `PageHeading`, `school-panel`, `SchoolTabs`, `SchoolStatus` e `SchoolTable` com os tokens A+ e Contemporary Tradition. O cadastro de produto divide associação, descrição, preços/variações e publicação. A gestão de estoque mantém números de quantidade e histórico; pedidos e vendas continuam com suas ações e permissões atuais. Avisos separam editor/listagem das preferências internas e push. A administração do portal separa emissão de convites, contas/vínculos e solicitações contratuais; os links de ativação e recuperação continuam temporários e visíveis somente após emissão. Configurações, galeria, vídeos e promoção institucional preservam autorização e publicação de mídia. Tabelas rolam dentro do painel em mobile; formulários reorganizam controles em coluna. Chromium na organização local cobriu 1440/768/390 px em claro/escuro sem overflow, com imagens identificáveis desfocadas nas evidências de documentação. Consulte `screenshots/goal17e3/README.md`. A aprovação visual final permanece com a usuária.

### Continuação do GOAL 20 na Shen Zhen Tao

O editor de abertura restringe os controles a seções permitidas. Os botões de reordenação têm rótulo acessível e funcionam por teclado. A prévia mostra apenas o texto, a capa e os blocos selecionados. Os vínculos de certificados ficam no histórico, em painel lateral. A busca rápida de experimentais omite telefone e dados do questionário.

## Automotive · operação comercial

Manter os acessos existentes a estoque e interessados. Negociações usam colunas por etapa com expansão de um negócio e formulários sob demanda. No celular, manter os grupos empilhados e a navegação inferior. Separar requisitos obrigatórios, recomendações e informação interna na ficha. Exibir dinheiro em reais e identificar o resultado bruto registrado. [Roteiro](GOAL_21_RELATORIO.md).
