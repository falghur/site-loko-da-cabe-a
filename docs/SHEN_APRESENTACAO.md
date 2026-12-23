# Apresentação institucional da Shen Zhen Tao

**Validação técnica local concluída em 23/12/2026.** A aprovação visual do cliente continua pendente. Para revisar no site em execução, abra [Shen Zhen Tao](http://localhost:4322/modalidades/shen-zhen-tao/) e [A escola](http://localhost:4322/sobre/).

O título, a identificação Kung Fu e a logo passaram a compor uma única abertura. O desktop coloca a marca à direita e o celular a centraliza acima do título. O resumo cadastrado continua disponível. A seguir, a página apresenta os demais dados publicados da modalidade. Saíram da apresentação os retratos, suas legendas e a linha do tempo. O texto de história da modalidade também permanece oculto somente para a Shen Zhen Tao. Em A escola, foram mantidos a apresentação, a filosofia, os valores, os professores e as ações. A Revista e a história da Bukan permanecem independentes.

## Capturas

Capturas reais do Chromium no site local, com a mesma largura e tema em cada par. A composição fotográfica anterior era uma prévia do servidor de desenvolvimento. Os nomes e a linha do tempo também apareciam na versão compilada. Os textos de teste já publicados no ambiente local foram mantidos como estavam.

| Página e tema | Desktop 1440 × 1024 | Celular 390 × 900 |
|---|---|---|
| Shen Zhen Tao · claro | [Antes](screenshots/shen-institucional/antes-shen-light-1440.png) · [Depois](screenshots/shen-institucional/depois-shen-light-1440.png) | [Antes](screenshots/shen-institucional/antes-shen-light-390.png) · [Depois](screenshots/shen-institucional/depois-shen-light-390.png) |
| Shen Zhen Tao · escuro | [Antes](screenshots/shen-institucional/antes-shen-dark-1440.png) · [Depois](screenshots/shen-institucional/depois-shen-dark-1440.png) | [Antes](screenshots/shen-institucional/antes-shen-dark-390.png) · [Depois](screenshots/shen-institucional/depois-shen-dark-390.png) |
| A escola · claro | [Antes](screenshots/shen-institucional/antes-escola-light-1440.png) · [Depois](screenshots/shen-institucional/depois-escola-light-1440.png) | [Antes](screenshots/shen-institucional/antes-escola-light-390.png) · [Depois](screenshots/shen-institucional/depois-escola-light-390.png) |

## Critérios de aceite

| ID | Resultado local | Evidência |
|---|---|---|
| CA-01 | Aprovado | Desktop sem retratos, legendas ou requisição da prévia. |
| CA-02 | Aprovado | Mesmo resultado em celular, inclusive 320 px. |
| CA-03 | Aprovado | Logos oficiais WebP da pasta branding, iguais às do rodapé, sem nova imagem. |
| CA-04 | Aprovado | Imagens decodificadas. Desvio inferior a 1 px em relação à altura proporcional, com object-fit contain. |
| CA-05 | Aprovado | Ausência da linha do tempo e do texto de História na apresentação da Shen Zhen Tao e em A escola. Teste com campos preenchidos. |
| CA-06 | Aprovado | Sem âncora exclusiva de História. Mesmos links antes e depois. Todos os 15 destinos internos responderam 200, incluindo os dois links para aula experimental. |
| CA-07 | Aprovado | Inspeção desktop da marca e do título em duas colunas nos dois temas. |
| CA-08 | Aprovado | Em 320, 360, 390 e 430 px, centro da logo a menos de 1 px do centro da janela. |
| CA-09 | Aprovado | Introdução unificada, sem contêiner vazio. Em 1440 px no claro, o título das graduações aparece a 458 px do topo. |
| CA-10 | Aprovado | Sem overflow nas 32 combinações. Logo dentro da janela, acima da próxima seção. |
| CA-11 | Aprovado | Comparação dos demais textos e links das duas páginas. Conferidos também o banner e a história da Bukan. |
| CA-12 | Aprovado | Regressão pública de navegação, temas, grade, pré-seleção de aula, vídeos, galeria, eventos, loja e modo offline com dados isolados. |
| CA-13 | Aprovado | Mudanças desta etapa restritas ao site público, teste e documentação. Link do Portal preservado. |
| CA-14 | Aprovado | Nenhum arquivo ou componente da Guara Motors alterado. |
| CA-15 | Aprovado | Check, build, dois roteiros de navegador e git diff --check passaram. |
| CA-16 | Aprovado | Arquivos originais e componente histórico mantidos. Sem comandos de banco ou migrations. |

## Arquivos e validação

- `apps/martial-arts-web/src/components/shen-zhen-tao/ShenBanner.astro` reúne a identificação e a marca com dimensões intrínsecas, tema e alinhamento responsivo.
- `apps/martial-arts-web/src/pages/modalidades/[slug].astro` seleciona a introdução para a Shen Zhen Tao e deixa de carregar ShenHistory.
- `apps/martial-arts-web/src/pages/sobre/index.astro` mantém os blocos não históricos e adapta o rótulo acessível ao conteúdo visível.
- `apps/martial-arts-web/scripts/test-tradition.mjs` verifica a marca proporcional nos dois temas, a ausência de História e a preservação dos demais campos.
- `docs/PROJECT_STATUS.md`, este relatório e as capturas em `docs/screenshots/shen-institucional/` registram a entrega.

| Verificação executada | Resultado |
|---|---|
| `pnpm check` no site | 107 arquivos, zero erros, avisos ou sugestões do Astro. O Vite emitiu avisos de depreciação da configuração de esbuild do plugin React. |
| `pnpm build` | Build SSR concluído. Busca nos artefatos sem referência a masters-preview ou ao cabeçalho ShenHistory. |
| `node scripts/test-tradition.mjs` | Aprovado sobre o build com servidor de dados sintéticos local, sem envio comercial. |
| `node scripts/test-public-browser.mjs` | 32 combinações de rotas e larguras no cenário sem organização. Noindex, foco e estado indisponível verificados. |
| Chromium no site local | 320, 360, 390, 430, 768, 1024, 1440 e 1920 px, temas claro e escuro, nas duas páginas. Sem erros no console ou carregamento dos mestres na execução final. |
| `git diff --check` | Aprovado. |

As duas logos disponíveis em WebP são opacas e os PNGs equivalentes têm alpha integralmente opaco. O fundo branco ou preto foi integrado ao tema com CSS apenas nessa apresentação. As imagens continuam intactas, com resolução de 717 × 599 no claro e 966 × 818 no escuro. A skill Huashu Design não estava disponível. A revisão seguiu os estilos e tokens do próprio site. As larguras foram simuladas no Chromium, sem homologação em aparelhos físicos. Não houve alteração no comportamento dos formulários ou envio de solicitações reais.
