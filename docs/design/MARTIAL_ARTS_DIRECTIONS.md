# Artes marciais — propostas visuais

## Site público — Stitch

A referência entregue em `design-references/stitch_psor (1).zip` contém três propostas para o início e seis telas internas. Adotamos a proposta 1, Tradição contemporânea, por continuidade com a direção aprovada. A numeração do arquivo é própria do Stitch. A revisão visual pela proprietária permanece pendente.

O site público usa Plus Jakarta Sans local, branco, marfim, grafite, vermelho e detalhes dourados. O Krav Maga usa grafite e azul. As margens variam de 16 a 48 px. O tema claro é inicial e o site respeita a preferência gravada. As imagens configuradas pela escola têm prioridade sobre as ilustrações de apoio. O guia de implementação está em `apps/martial-arts-web/src/styles/tradition.css`.

A página de contato mantém o pedido de aula visível e aceita uma modalidade ou turma publicada como preferência. A loja usa filtros laterais recolhíveis, grade ou lista e seletores de 10, 20 ou 40 itens. A API continua com lotes de 20. A camada de apresentação consulta as páginas necessárias para exibir os números e mantém as setas se a contagem falhar. O portal e o painel mantêm seus próprios fluxos.

## Histórico

> Registro histórico. As rotas de prévia foram retiradas após a aprovação do layout.

Registro histórico das propostas visuais. A Direção 3 — Tradição contemporânea foi aprovada no GOAL 09 e permanece vigente; este documento conserva as alternativas descartadas para referência histórica. Conteúdo, marca, modalidades e figuras provisórias das propostas não representam informação comercial confirmada. As logos oficiais Shen Zhen Tao e Krav Maga Bukan foram integradas posteriormente no GOAL 18A sem redesenho da direção aprovada; o mapeamento e os arquivos estão em [`GOAL_18A_BRAND_IDENTITY.md`](../qa/GOAL_18A_BRAND_IDENTITY.md).

## Referências e ferramentas

- [Tina Takahashi Martial Arts School, estudo visual](https://dribbble.com/shots/25213690-Website-Design-for-Martial-Arts-School): energia e escala tipográfica.
- [Kata, template de estúdio](https://hatchable.com/sites/kata): ritmo editorial e apresentação de escola.
- Astro, CSS e Chromium/Playwright local. Huashu Design, Frontend Design e MCP shadcn/ui não estavam disponíveis na sessão; nenhuma instalação global foi realizada.

## Direções

1. **Tradicional e filosófica** — verde profundo `#34463d`, papel `#ede8db`, Georgia e sans-serif para rótulos. Arco, seções centradas e lista de modalidades sugerem calma e disciplina. Forte para transmitir tradição; menos expressiva para uma escola que queira enfatizar intensidade.
2. **Força e movimento** — carvão `#141619`, lima `#d8f344`, Arial e Impact quando disponíveis. Blocos diagonais, letras grandes e faixas contrastantes priorizam energia. Forte presença esportiva; a cor intensa pode não corresponder ao tom desejado.
3. **Tradição contemporânea** — marfim `#f4f1ea`, terracota `#a74d37`, carvão `#252523`, Georgia e Arial. Composição editorial, círculo e cartões assimétricos combinam sobriedade e calor. Versátil, mas depende de boas fotografias para ganhar personalidade específica.

A direção 3 é a recomendação inicial por combinar acolhimento, clareza e linguagem contemporânea sem presumir modalidade. A decisão pertence à proprietária.

## Decisões para aprovação

- Qual direção representa melhor a escola? Há elementos de outras que merecem ser combinados?
- Qual é o nome oficial, público principal e conjunto de modalidades realmente oferecidas?
- Quais valores, história, instrutores e informações de contato foram autorizados para publicação?
- Haverá fotografias próprias autorizadas de pessoas, treinos e ambiente? Qual tom visual elas devem ter?

## Decisão e implementação — GOAL 09

A proprietária aprovou a Direção 3. A homepage e as páginas institucionais usam sua paleta, Georgia/Arial, composição editorial e arte provisória. A navegação foi ampliada para as páginas reais e cartões demonstrativos foram substituídos por estados vazios; nenhum conteúdo de negócio foi presumido. Os estudos anteriores continuam disponíveis apenas no servidor de desenvolvimento. Conteúdo, instrutores, modalidades, horários, fotografias, canais de contato e disponibilidade de aula experimental precisam de confirmação.

## Aplicação no site público

A fundação pública usa marfim, carvão, terracota, títulos em Georgia e texto em Arial. Cabeçalho amplo, menu móvel nativo e rodapé oferecem acesso ao Portal do Aluno. A homepage usa o nome e o texto configurados. Fotografias publicadas aparecem com o contexto da galeria, da modalidade ou do perfil. A agenda agrupa os horários publicados por turma, com modalidade identificada e horário legível no celular. Campanhas de matrícula continuam acessíveis apenas pelo link controlado. O portal autenticado conserva sua apresentação.

## GOAL 18C.2

A primeira etapa usa a referência `references/02-martial-arts.webp`, o HTML e CSS Shen Zhen e as capturas desktop e mobile de `guia-layout-18c (1).zip`. A direção editorial anterior permanece como histórico. A direção em revisão usa preto, carvão, vermelho e branco, tipografia sem serifa condensada, gradiente no hero e cartões com acentos vermelhos. Logos vêm do GOAL 18A. Imagens autorizadas e textos vêm das configurações existentes, com arte institucional na ausência de fotos.

O tema padrão é escuro. A chave `shen-zhen-public-theme` é lida no cabeçalho do documento antes da renderização. Os tokens em `school-sports.css` trocam fundo, superfícies, bordas, texto e acentos. O escopo inicial compreende home e índice de modalidades. A aprovação manual precede o uso da direção nas demais páginas. Huashu Design indisponível nesta sessão.

### Páginas públicas internas

O kit `shen-paginas-18c2.zip` orienta o cabeçalho interno compacto, painéis institucionais, cartões de sessões por dia, mídia em grade e contato em duas colunas. As rotas públicas reutilizam a preferência `shen-zhen-public-theme` e os tokens de `school-sports.css`. O rodapé usa navegação agrupada e ocupa a base da janela em páginas curtas. A galeria preserva o enquadramento na ampliação, e os vídeos usam proporção 16:9 e fallback institucional. O Portal, o formulário privado de inscrição e as prévias isoladas preservam seus layouts.

### Navegação pública Shen Zhen Tao — Modelo C

O kit `navegacao-18c.zip` define o cabeçalho fixo e arredondado. O bloco principal reúne Início, A escola, Modalidades, Horários e Loja. Mais reúne Professores, Galeria, Vídeos, Contato e o atalho à aula experimental. Portal do Aluno e o seletor de tema ficam no grupo de ações. A navegação móvel mantém os destinos e a ação Portal visível. O tema escuro permanece como padrão.

### Portal do Aluno — GOAL 18C.3A

O Portal adapta o Modelo C para uso autenticado. O bloco de navegação desktop fica junto aos controles de aluno, notificações, tema e conta. A navegação mobile fica no rodapé com suporte à área segura. O painel prioriza aluno selecionado, frequência, próxima aula e modalidades. Login e painel usam as variantes oficiais existentes e herdam os tokens de `portal-sports.css`. A chave `portal-theme` mantém a preferência do usuário. O tema escuro é o padrão e o documento aplica a preferência antes da hidratação. O manifesto e o service worker seguem o fluxo existente. A primeira etapa aguarda revisão visual antes de reformular as composições das demais telas.
