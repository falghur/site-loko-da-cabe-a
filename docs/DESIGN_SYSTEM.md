# Design system — Guara Motors

## Regra oficial

**A Direção 2 é a identidade visual definitiva e obrigatória do projeto.** As direções 1 e 3 foram descartadas. Não criar propostas ou identidades alternativas sem solicitação explícita da proprietária.

Toda nova interface deve consultar e seguir este sistema. Huashu Design pode apoiar a execução, mas deve trabalhar dentro destes tokens e padrões. Evite resultados genéricos; preserve personalidade editorial, consistência, confiança comercial, clareza e usabilidade. O futuro painel administrativo deve manter a mesma identidade e adaptar a densidade à sua função.

Prime Motors foi o nome demonstrativo das propostas. A identidade pública usa Guara Motors, com a Direção 2 aprovada. Fotos atmosféricas não representam os veículos do catálogo. Não invente fatos comerciais nem sugira relação com marcas ou estoque reais.

O perfil oficial observado é [@guaramotors](https://www.instagram.com/guaramotors/). Sem arquivo oficial de logo autorizado, cabeçalho e rodapé apresentam o nome tipograficamente; o favicon genérico preexistente não deve ser confundido com a marca. A interface administrativa permite configurar nome e textos e publicar logo, imagem principal e imagem institucional, com confirmação explícita de autorização. Usar os tokens aprovados; não alterar cores da Direção 2 com base apenas no feed social.

## Princípios da Direção 2

- Composição editorial com títulos serifados expressivos, combinados a texto e controles sem serifa.
- Fotografia atmosférica em áreas de destaque, identificada como ilustrativa e acompanhada por contraste suficiente.
- Superfícies claras, espaços generosos e ritmo previsível entre seções; fundos escuros ficam restritos à fotografia, ao rodapé e a componentes de navegação correspondentes.
- Cards comerciais claros, com dados hierarquizados, preço fácil de localizar e estados legíveis por texto e cor.
- Movimento discreto; nunca comunicar conteúdo ou estado apenas por animação.
- Manter a identidade aprovada ao ampliar páginas, componentes e estados. Não copiar identidade de sites de referência.

## Tokens centralizados

`apps/automotive-web/src/styles/tokens.css`, bloco `:root`, é a única fonte para tokens CSS do produto. Componentes e estilos novos devem usar esses tokens; tokens derivados podem representar contextos específicos, mas devem apontar à paleta semântica quando possível.

### Cores

| Grupo | Tokens principais | Aplicação |
| --- | --- | --- |
| Superfícies | `--color-page`, `--color-page-soft`, `--color-surface`, `--color-surface-raised`, `--color-night`, `--color-white` | Fundo, seções, cards e rodapé |
| Texto | `--color-ink`, `--color-ink-soft`, `--color-muted`, `--color-muted-on-dark`, `--color-copy-on-photo` | Hierarquia tipográfica em fundos claros e escuros |
| Identidade | `--color-accent`, `--color-accent-bright`, `--color-accent-on-photo`, `--color-accent-on-photo-strong`, `--color-lilac` | Ações, links, numeração e ênfase editorial |
| Linhas e superfícies de mídia | `--color-line`, `--color-line-on-dark`, `--color-card-border`, `--color-card-border-hover`, `--color-control-hover` | Separação, contornos e hover de controles |
| Disponibilidade | `--color-status-available*`, `--color-status-reserved*`, `--color-status-sold*` | Texto, contorno e fundo dos três estados |
| Formulários | `--color-status-error`, `--color-status-error-soft`, `--color-outline-muted` | Erros, avisos e contorno acessível |
| Apoio | `--color-footer-*`, `--color-menu-*`, `--color-copy-on-photo-*`, `--color-*-border` | Contraste em rodapé, navegação e rótulos |

Gradientes de seção e ilustrações também ficam centralizados em `--gradient-hero-shade`, `--gradient-hero-shade-mobile`, `--gradient-about-shade`, `--gradient-vehicle-media` e `--gradient-vehicle-placeholder`. Preserve seus valores ao alterar componentes; mudanças de aparência exigem solicitação.

### Tipografia, espaçamento e movimento

| Tokens | Uso |
| --- | --- |
| `--font-body`, `--font-display`, `--font-display-weight`, `--tracking-display` | Famílias sem serifa e serifada, peso e desenho dos títulos |
| `--font-size-body`, `--font-size-body-small`, `--font-size-caption`, `--font-size-button`, `--font-size-navigation`, `--line-height-body` | Escala base e funções tipográficas de interface |
| `--content-width`, `--container-gutter`, `--space-section` | Largura de leitura, margens fluidas e ritmo vertical |
| `--space-1` a `--space-16` | Escala de espaçamento para componentes e páginas novos |
| `--height-control`, `--border-width-default`, `--radius-control` | Dimensão e geometria consistentes dos controles |
| `--focus-ring`, `--focus-ring-offset` | Foco visível e consistente para teclado |
| `--motion-fast`, `--motion-medium`, `--shadow-card`, `--shadow-card-hover`, `--shadow-menu` | Transições e elevação discreta |

Títulos de campanha podem usar as escalas fluidas `clamp()` existentes para manter o ritmo editorial. Não substituir os títulos serifados por uma escala genérica uniforme.

## Padrões de componentes

### GOAL 14B — mídia e promoção institucional

Vídeos respeitam a moldura e a hierarquia editorial já usadas no produto, com proporção de origem (vertical ou horizontal), poster otimizado, controles nativos e sem autoplay. Depoimentos só entram na homepage com publicação e autorização confirmadas; blocos institucionais usam menor destaque que o catálogo e ficam ocultos/desativados sem conteúdo válido. Formulários e estados de processamento seguem componentes administrativos existentes; não introduzir nova paleta ou identidade.

### GOAL 17B — Catálogo e Radar

A homepage apresenta veículos recém-publicados fora da seleção de destaques. A ficha agrupa disponibilidade, preço e ações. Em telas estreitas, os botões ocupam a largura da coluna no fluxo da página. O agendamento na ficha depende da disponibilidade configurada.

No Radar, os dados de contato e as preferências da busca são agrupados com legendas. Filtros avançados usam expansão nativa. O estado de envio e a confirmação aparecem no próprio formulário, com instruções de verificação e acesso ao cancelamento privado quando aplicável.

### Botões e links de ação

- Usar o padrão `.button` para ações principais; escolher `.button--light` sobre fotografia escura, `.button--primary` em superfícies claras e `.button--secondary` para ação de menor ênfase.
- Manter altura mínima de 44 px em controles interativos; o botão editorial atual tem 52 px.
- Texto curto com verbo claro, foco visível, estado desabilitado explícito e contraste suficiente. Links de texto mantêm sublinhado ou outro sinal quando necessários para reconhecimento.
- Não usar hover como único meio de descoberta.

### Cards

- Veículos: reutilizar `VehicleCard.astro`, com imagem ou placeholder, identificação demonstrativa, especificações em grupos, preço e estado.
- Manter superfície clara, contorno semântico, sombra moderada e áreas de imagem com proporção consistente. A informação essencial permanece fora da imagem.
- Não transformar cards em links até existir rota de destino funcional.
- Novas categorias de card devem seguir a mesma superfície, contorno, hierarquia e comportamento de foco.

### Inputs e formulários

- Usar `.form-layout`, `.form-field`, `.form-label`, `.form-control`, `.form-help` e `.form-message` como base visual.
- Associar rótulo ao campo; mostrar ajuda e erros em texto próximo; sinalizar erro também com `aria-invalid` e cor sem depender apenas dela.
- Usar controles de largura total, fundo de superfície, contorno da paleta, dimensões mínimas consistentes e espaço vertical da escala.
- Mensagens de sucesso e erro devem ser específicas, anunciáveis por tecnologia assistiva e não depender apenas de toast temporário.

## Padrões para etapas futuras

Links de publicações sociais, quando disponíveis no detalhe, são apresentados como links textuais secundários no contexto do veículo. Não usar embeds, imagens externas ou contadores sociais; a seção só aparece quando há links autorizados.

Os padrões abaixo orientam trabalho posterior e não autorizam implementar funcionalidades:

| Área | Padrão visual e de interação |
| --- | --- |
| Catálogo | Cabeçalho e rodapé compartilhados, apresentação editorial, filtros compactos quando aprovados, grid responsivo e cards reutilizáveis. |
| Detalhes do veículo | Galeria com fotos autorizadas, resumo de preço e disponibilidade, dados em grupos legíveis e ação de contato clara. |
| Login administrativo | Superfície clara e contida, título direto, campos com rótulos, ajuda para erros e ação primária; sem hero de campanha atrás do formulário. |
| Dashboard | Navegação de trabalho compacta, cabeçalhos claros, indicadores agrupados e listas/tabelas com prioridade à leitura e à tarefa. |
| Cadastro e edição | Formulários por grupos relacionados, rótulos persistentes, validação junto ao campo, confirmação clara e preservação dos dados em erros. |
| Upload de fotos e vídeos | Área de seleção identificada, prévias com proporção consistente, progresso e erro textuais, indicação de licença e confirmação de remoção. |
| Tabelas | Cabeçalhos semânticos, alinhamento previsível de texto e valores, espaçamento de leitura e rolagem contida em telas estreitas. |
| Modais | Título e ação de fechar visíveis, foco inicial apropriado, foco contido, fechamento por Escape e retorno de foco ao acionador. |
| Erro, sucesso e disponibilidade | Cor semântica acompanhada de texto e ícone/forma; mensagens específicas e consistentes em páginas, cards e formulários. |

## Acessibilidade e responsividade

- Usar HTML semântico, hierarquia de títulos coerente, nomes acessíveis, navegação por teclado e foco visível.
- Manter contraste de texto normal de pelo menos 4,5:1 e de elementos de interface conforme WCAG AA.
- Corpo de texto com pelo menos 14 px (16 px como padrão); rótulos e metadados com pelo menos 12 px; alvos interativos com pelo menos 44 × 44 px.
- Respeitar `prefers-reduced-motion`. Nenhuma informação pode depender de movimento, cor isolada ou hover.
- Validar em 375, 768, 1024 e 1440 px; evitar overflow horizontal e preservar leitura quando imagens falharem.
- Identificar conteúdo e fotos demonstrativos. Documentar origem e licença em [`ASSET_SOURCES.md`](ASSET_SOURCES.md).

## Implementação

- Astro com TypeScript strict e adapter oficial Node em modo standalone. Homepage e catálogo público seguem pré-gerados com `prerender = true`; login, painel e endpoints administrativos renderizam sob demanda.
- Fonte ativa em `apps/automotive-web/src/`; assets públicos em `apps/automotive-web/public/`. Layouts e padrões reutilizáveis em `apps/automotive-web/src/layouts/` e `apps/automotive-web/src/components/`; estilos globais em `apps/automotive-web/src/styles/global.css`, que importa `tokens.css`.
- Páginas administrativas usam superfícies claras, títulos serifados, controles e cores dos tokens existentes. O painel privilegia leitura e tarefa; não usa hero de campanha, indicadores fictícios ou aparência de dashboard genérico.
- Campos de login reutilizam `.form-layout`, `.form-field`, `.form-label`, `.form-control` e `.form-message`; o controle mostrar/ocultar senha deve ter nome e estado acessíveis. Erros ficam junto ao formulário e carregamento não pode impedir tentativa sem JavaScript.
- Saída de sessão é uma operação POST visível, com estado de foco e retorno ao login; não representar logout como link GET.
- Consulte [`AGENTS.md`](../AGENTS.md) para regras permanentes, [`ARCHITECTURE.md`](ARCHITECTURE.md) para limites de servidor/dados e [`PROJECT_STATUS.md`](PROJECT_STATUS.md) para escopo concluído e pendências.

## Fundação pública do GOAL 04

- Homepage, catálogo e detalhes do estoque publicado são renderizados sob demanda em Astro. Componentes de navegação e cards continuam Astro. A interação existente usa TypeScript no navegador para menu e comportamento do site, sem hidratação React no público.
- O título do card abre o detalhe e recebe sublinhado no hover e no foco. O detalhe adota a tipografia editorial, fundo claro, superfície de mídia e estados da Direção 2, com navegação superior escura, breadcrumb e volta ao catálogo. A página mostra as variantes da mídia verificada, com aviso se a imagem estiver indisponível.
- Os valores de cor, tipografia, espaçamento, contornos, sombras, movimento e foco são os mesmos da baseline em `tokens.css`. Os breakpoints existentes continuam nos pontos de uso em CSS. O detalhe empilha em até 760 px.
- Tailwind 4.3.5 é compilado via Vite. Apenas o detalhe importa `catalog-utilities.css`, com utilitários `tw:`, sem Preflight. Espaçamento, cores e fontes de marca continuam nos tokens próprios. [Preflight no Tailwind](https://tailwindcss.com/docs/preflight#disabling-preflight)
- Os WebP licenciados e suas codificações foram preservados. Os elementos informam dimensões intrínsecas e mantêm prioridade alta no hero, carregamento tardio e decodificação assíncrona na região institucional. A mídia opcional do detalhe informa dimensões; as imagens adicionais são tardias.

Capturas Chromium do GOAL 04 em 375, 768, 1024 e 1440 px. As oito imagens comparáveis de homepage e catálogo coincidiram com a baseline. Os detalhes foram inspecionados sem overflow, com navegação por teclado, foco visível, menu operável e contraste de texto aferido. Huashu Design estava indisponível; foram usadas as referências aprovadas deste repositório. [Capturas GOAL 04](screenshots/goal04/)

## Estoque público dinâmico

O GOAL 06C aplica a Direção 2 ao estoque publicado. A homepage mantém a hierarquia editorial e a fotografia atmosférica com crédito. Cards usam fotos verificadas com proporções consistentes. No catálogo, os filtros ficam antes dos resultados e a paginação mantém a consulta. Situações comerciais têm texto explícito. A galeria preserva a foto inteira e oferece miniaturas, botões, teclado e ampliação em diálogo.
