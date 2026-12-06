# GOAL 17A.1 — Auditoria visual e direções

## Atualização — Direção A+ (proposta corrente)

As três direções seguintes foram o estudo inicial e nenhuma foi aprovada. Após revisão, a única proposta refinada desta etapa é **A+**, que usa A como base e B para densidade operacional. A+ também aguarda aprovação visual e não foi aplicada ao produto. Consulte o [protótipo e as 12 capturas A+](a-plus/README.md) e [abra a prévia isolada](a-plus.html).

## Escopo e método

Auditoria somente de leitura das telas Admin autenticadas no Docker local, com uma conta sintética Smoke Automotive autorizada nos dois módulos. Foram capturadas 7 telas em tema claro/escuro e desktop (1440×1000)/mobile (390×844), mais o drawer de navegação mobile. A conta só criou uma sessão de autenticação; não houve escrita em dados de negócio.

O runtime local e as três bases estavam saudáveis. Huashu Design não está instalado nem disponível entre as ferramentas desta sessão. A auditoria consultou `docs/DESIGN_SYSTEM.md` e `docs/ADMIN_DESIGN_SYSTEM.md`; as direções propostas preservam a Direção 2 Automotive e a identidade Martial Arts Contemporary Tradition, sem substituir os sistemas aprovados.

## Achados da auditoria

- **Editor de rotinas — defeito confirmado:** `apps/admin/src/modules/martial-arts/training-routines.tsx` usa `.school-page`, `.school-panel` e `.school-form-grid`. Não há regras correspondentes para esses seletores em `apps/admin/src/styles/admin.css` ou `inventory.css`; os estilos de formulário existentes são escopados a `.stock-page`/`.stock-dialog`. Os controles caem no estilo nativo do navegador, o formulário não forma uma grade, rótulos se juntam aos campos e falta separação visual entre exercício, público e ações. Isso é ausência efetiva de CSS, não apenas uma decisão visual inacabada. A tela ainda expõe texto de desenvolvimento (“Conteúdo privado · GOAL 15C.2” e bloqueio referenciado como GOAL 15C.3).
- **Formulários escolares:** o mesmo padrão parcialmente sem estilo aparece na biblioteca de graduação. Campos e selects ficam visualmente contíguos; a ordem é compreensível pelo texto, mas difícil de percorrer visualmente.
- **Navegação Martial Arts:** sidebar e drawer mostram uma lista longa e plana de rotas (acadêmico, financeiro, conteúdo, website, eventos e portal misturados). Em desktop, ocupa quase toda a altura; no mobile, o drawer exige rolagem longa. A Automotive é menor, mas ainda plana.
- **Tabelas no mobile:** estudantes e veículos permanecem dentro da largura do viewport por rolagem da região da tabela. Isso evita alargar a página, mas colunas ficam fora da área visível e os cabeçalhos não deixam a rolagem horizontal especialmente evidente. No Financeiro, a tabela extensa tem a mesma limitação.
- **Estoques Automotive:** hierarquia, filtros, tabela, botões e estados estão aplicados e legíveis em ambos os temas. Com 20 linhas, as ações repetidas ocupam altura considerável; em mobile a tabela é navegável por scroll horizontal.
- **Financeiro:** controles e tabela estão estilizados e os temas funcionam. Há bastante densidade de dados e alguns nomes/descrições sintéticos longos ampliam a altura das linhas. Foi observado texto de interface “Valor em centavos” em operação de cobrança; a adequação do rótulo deve ser avaliada em escopo futuro, sem mudar a regra financeira nesta auditoria.
- **Dashboard e estados:** tema claro/escuro alterna corretamente. A identidade compartilhada usa Georgia e tons oliva/neutros. Falta um tratamento visual administrativo próprio que reforce, sem misturar, a identidade martial.
- **Dados:** as telas mostram registros sintéticos, identificados por DEMO nos registros. As imagens são capturas locais de auditoria, não screenshots comerciais.

## Proposta de navegação

Agrupar apenas rotas e permissões já existentes. Grupos podem recolher/expandir e ocultar grupos sem permissão. Rotas e guards permanecem intactos.

### Martial Arts

1. **Visão geral** — painel do módulo.
2. **Acadêmico** — Alunos, Matrículas, Turmas, Presenças, Modalidades, Professores, Graduações, Exames, Avaliações e evolução, Conquistas verificadas.
3. **Financeiro** — Planos, Financeiro, Relatórios.
4. **Treinamento** — Biblioteca de graduação, Rotinas de treino.
5. **Eventos** — Eventos, Certificados.
6. **Loja** — Produtos, Categorias, Estoque, Vendas, Pedidos (quando permitidos).
7. **Comunicação** — Aulas experimentais, Avisos do portal.
8. **Website** — Configurações, Galeria, Vídeos, Divulgação automotiva.
9. **Portal** — Portal do aluno.

Os agrupamentos organizam a sidebar; não criam módulo ou tela nova. Aulas experimentais é a funcionalidade existente de entrada de interessados.

### Automotive

1. **Visão geral** — painel do módulo.
2. **Estoque** — Estoque, Marcas, Modelos, Equipamentos.
3. **Comercial** — Interessados, Agendamentos.
4. **Próximas chegadas** — lista existente.
5. **Mídia** — Vídeos, Depoimentos.
6. **Website** — Dados comerciais, Divulgação da escola.

Não existe área Automotive de vendas/negócios fechados ou CRM no Admin atual. O grupo Comercial organiza Interessados e Agendamentos existentes sem criar uma função de venda.

## Direções propostas

Os protótipos são estáticos e isolados; controles de protótipo permitem alternar direção, tela e tema. Os exemplos de nomes e valores são fictícios e claramente demonstrativos. As três direções preservam as paletas/direções de marca já aprovadas: automotive editorial verde-oliva e Martial Arts Contemporary Tradition em terracota/creme.

### A — Editorial operacional

- Georgia em títulos; sans-serif em navegação, controles e leitura de tabela.
- Superfícies claras e arejadas, linhas finas, acento de marca moderado; densidade baixa a média.
- Sidebar editorial com módulos e áreas agrupáveis; cabeçalho simples e breadcrumb.
- Tabelas com linhas confortáveis, estados em etiquetas discretas; filtros numa faixa própria.
- Formulários em blocos com labels persistentes e ações claras; botões sólidos só para ação principal.
- Cards retangulares com divisórias, sem sombra decorativa; tema escuro usa superfícies oliva/neutras e mantém contraste.
- **Vantagem:** menor distância do sistema atual e alinhamento direto com as identidades aprovadas. **Limitação:** listas muito extensas ainda geram páginas longas.

### B — Mesa de operações

- Sans-serif em controles e leitura, títulos serifados para preservar o caráter editorial; números tabulares/monoespaçados em colunas quando útil.
- Mais densa, alturas de linha e espaçamento menores, bordas diretas e cabeçalhos de tabela bem definidos.
- Sidebar mais estreita, grupos recolhíveis; header compacto com contexto e ações de página.
- Filtros compactos e alinhados; tabelas favorecem leitura de muitos registros e ações consistentes.
- Formulários em grade explícita, label sobre o campo, estados de validação próximos ao controle.
- Cards reduzidos a resumos úteis; botões secundários contornados; tema escuro baseado em contraste e separação por linha.
- **Vantagem:** melhora densidade para tarefas repetitivas e tabelas extensas. **Limitação:** pode ficar excessivamente utilitária e diminuir a sensação editorial se apertada além do protótipo.

### C — Área de trabalho

- Sans-serif em toda a interface, com ênfase tipográfica em título e números; superfícies por camada.
- Densidade média, espaço generoso entre áreas de trabalho, navegação contextual lateral.
- Sidebar de grupos mais curta; header de página destacado com contexto e ação principal.
- Filtros em faixa, tabela numa superfície de foco; resumo/cards apenas quando apoiam a próxima ação.
- Formulários como uma área contínua, seções nomeadas, campos agrupados e ações fixadas ao final do formulário.
- Status por combinação de cor e texto; tema escuro usa camadas nítidas sem brilho ou gradiente.
- **Vantagem:** foco forte por tarefa e editor complexo mais organizado. **Limitação:** usa mais área vertical e requer adaptação maior do shell existente.

## Previews

Todos os caminhos são relativos à raiz do repositório; `proposals.html` tem seletores funcionais de tela/direção/tema.

- [Protótipo interativo das três direções](proposals.html)
- **Direção A:** [Dashboard Martial claro](proposals/a-dashboard-light-desktop.png), [Editor Martial claro](proposals/a-routine-light-desktop.png), [Estoque Automotive claro](proposals/a-inventory-light-desktop.png), [dashboard escuro/mobile](proposals/a-dashboard-dark-mobile.png).
- **Direção B:** [Dashboard Martial claro](proposals/b-dashboard-light-desktop.png), [Editor Martial claro](proposals/b-routine-light-desktop.png), [Estoque Automotive claro](proposals/b-inventory-light-desktop.png), [dashboard escuro/mobile](proposals/b-dashboard-dark-mobile.png).
- **Direção C:** [Dashboard Martial claro](proposals/c-dashboard-light-desktop.png), [Editor Martial claro](proposals/c-routine-light-desktop.png), [Estoque Automotive claro](proposals/c-inventory-light-desktop.png), [dashboard escuro/mobile](proposals/c-dashboard-dark-mobile.png).
- **Auditoria real:** [lista de estoque desktop claro](current/automotive-inventory-light-desktop.png), [alunos mobile claro](current/martial-students-light-mobile.png), [financeiro desktop escuro](current/martial-finance-dark-desktop.png), [biblioteca desktop claro](current/martial-library-light-desktop.png), [editor de rotina desktop claro](current/martial-routines-light-desktop.png), [editor de rotina mobile claro](current/martial-routines-light-mobile.png), [formulário de veículo mobile escuro](current/automotive-vehicle-form-dark-mobile.png), [drawer mobile](current/navigation-mobile-drawer.png). Cada tela real também tem capturas desktop/mobile em ambos os temas, nos nomes `overview-*`, `automotive-inventory-*`, `martial-students-*`, `martial-finance-*`, `martial-library-*`, `martial-routines-*` e `automotive-vehicle-form-*` em `current/`.

## Recomendação e próximo escopo

Recomendo **Direção A** como base a discutir: mantém a continuidade com as duas identidades já aprovadas, corrige as falhas mais evidentes com risco visual menor e comporta grupos de navegação, formulários e estados sem trocar a linguagem editorial. Esta recomendação não é seleção nem autorização para redesenhar.

GOAL 17A.2, após aprovação explícita: (1) aplicar o shell agrupado preservando URLs, guards, permissões e navegação por teclado; (2) corrigir os estilos base do Admin e alinhar formulários escolares, começando pelo editor de rotina e biblioteca; (3) padronizar tabela/filtros/estados e acessibilidade em telas representativas; (4) manter Automotive Direção 2 e Martial Arts Direção 3 como temas independentes; (5) validar desktop/mobile, claro/escuro e fluxos afetados com testes visuais focados. A direção final, prioridade da aplicação e eventuais alterações de identidade continuam pendentes de aprovação.

## Execução

Capturas autenticadas feitas em Chromium no container local `platform-certificate-browser-local:16c0`; 29 capturas de telas atuais e 12 de protótipos. Protótipos capturados em desktop claro (3 telas × 3 direções) e mobile escuro (dashboard × 3 direções). Nenhum teste de aplicação ou regressão foi executado, por se tratar de auditoria visual e protótipos estáticos. Nenhuma migração, reset, mudança de aplicação ou alteração de dados de negócio ocorreu.
