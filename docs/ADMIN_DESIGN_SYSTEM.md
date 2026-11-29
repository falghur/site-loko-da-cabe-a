# Design system da administração

A interface usa superfícies neutras, oliva para ações e Georgia em títulos. Essa combinação adapta a hierarquia editorial da Direção 2 à leitura frequente de formulários e navegação. O painel tem uma paleta administrativa própria em CSS. A identidade pública da escola permanece para aprovação na etapa correspondente.

As referências de composição foram o formulário de login simples e os padrões de sidebar agrupada e recolhível do shadcn/ui. Foram consultados os recursos de design e ferramentas disponíveis. Huashu Design estava indisponível. [Direção 2](DESIGN_SYSTEM.md) · [Login](https://ui.shadcn.com/blocks/login) · [Sidebar](https://ui.shadcn.com/blocks/sidebar)

## Tokens e componentes

Os tokens vivem em `apps/admin/src/styles/admin.css`. `--background`, `--surface`, `--muted`, `--foreground` e `--muted-foreground` definem contraste e hierarquia. `--border` separa regiões e `--control-border` delimita campos. `--primary` e `--primary-foreground` formam o par de ação. `--destructive`, `--destructive-surface` e `--status-active` sinalizam estados. Tipografia, foco, espaçamento, raio, sombra e duração têm tokens próprios.

Tailwind organiza espaçamento e layout. Botão, campo, painel e feedback seguem convenções de composição do shadcn/ui. O dropdown de conta usa Radix e a iconografia é Lucide. O drawer usa diálogo nativo com título, Escape e retorno de foco. Campos têm rótulos, controles têm pelo menos 44 px e os estados anunciam carregamento e erro. As transições decorativas obedecem a `prefers-reduced-motion`.

O tema claro é o padrão. A chave `admin-theme` é a preferência visual persistida. A largura da sidebar recolhida permanece restrita à sessão de navegação da página.

## Navegação e organizações

A Visão geral mostra os módulos autorizados. A navegação lateral agrupa as páginas por módulo e expande o módulo ativo ao trocar. No celular, o mesmo menu está no drawer. A sessão continua validando os vínculos no servidor, inclusive quando o usuário escolhe o módulo pelo atalho na Visão geral.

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
