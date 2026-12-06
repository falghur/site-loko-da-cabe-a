# GOAL 17A.1 — Direção A+

Única proposta refinada nesta revisão. Combina a identidade editorial e arejada da Direção A com a densidade operacional da Direção B. Nenhuma aplicação foi alterada; a A+ ainda aguarda aprovação visual.

## Protótipo

Abra [`../a-plus.html`](../a-plus.html) no navegador. Controles funcionais: seletor de organização, recolher grupos, estado ativo de navegação, tema claro/escuro, menu de conta e drawer mobile. A sidebar apresenta apenas os grupos do contexto selecionado. Guara Motors usa seu nome e identidade; Shen Zhen Tao só aparece quando Martial Arts está selecionado.

Os três quadros principais são painel da escola, editor de rotinas e estoque Automotive. O painel mostra os horários pendentes de confirmação das três turmas oficiais, sem inventar horários ou capacidades. Indicadores sem fonte local ficam vazios. O editor cobre os campos existentes de rotina, alvos e exercícios, além das ações de rascunho/publicação. No Automotive há miniaturas vetoriais ilustrativas, filtros e status de estoque/publicação; nomes e valores reais são omitidos.

Tipografia: DejaVu Sans para controles/leitura; DejaVu Serif em títulos principais. Automotive mantém a linguagem editorial da Direção 2; Martial Arts usa serifas seletivamente em títulos dentro de uma interface operacional sem serifa. Os arquivos TTF estão incluídos para tornar as capturas reprodutíveis no Chromium local, cujo fallback sem fontes renderizava todo o texto em monoespaçada. Licenças estão em `assets/DejaVu-LICENSE.txt`; as fontes não são dependências do produto.

## Capturas

1440×1000 desktop e 390×844 mobile, em tema claro e escuro. O drawer mobile foi capturado separadamente:

| Tela | Desktop claro | Desktop escuro | Mobile claro | Mobile escuro |
|---|---|---|---|---|
| Martial Arts · painel | [PNG](screenshots/martial-dashboard-light-desktop.png) | [PNG](screenshots/martial-dashboard-dark-desktop.png) | [PNG](screenshots/martial-dashboard-light-mobile.png) | [PNG](screenshots/martial-dashboard-dark-mobile.png) |
| Martial Arts · rotinas | [PNG](screenshots/martial-routine-light-desktop.png) | [PNG](screenshots/martial-routine-dark-desktop.png) | [PNG](screenshots/martial-routine-light-mobile.png) | [PNG](screenshots/martial-routine-dark-mobile.png) |
| Guara Motors · estoque | [PNG](screenshots/auto-inventory-light-desktop.png) | [PNG](screenshots/auto-inventory-dark-desktop.png) | [PNG](screenshots/auto-inventory-light-mobile.png) | [PNG](screenshots/auto-inventory-dark-mobile.png) |

- [Drawer mobile Guara Motors · tema escuro](screenshots/guara-navigation-dark-mobile.png)

## Validação visual focada

`capture-a-plus.mjs` executa Chromium no container local e salva as 12 combinações acima. Confirmou fonte carregada, ausência de overflow horizontal da página, ações primárias dentro do viewport, troca de organização sem vazamento de módulo/branding, grupos recolhíveis, alternância de tema e drawer mobile aberto. Tabelas Automotive mudam para cartões no mobile. O formulário mobile empilha controles e mantém a barra de ações visível; para a captura longa, a barra foi temporariamente posicionada no fluxo normal para não cobrir campos.
