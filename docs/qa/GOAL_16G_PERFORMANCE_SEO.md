# GOAL 16G — Performance, Optimization and SEO

**Status:** tecnicamente concluído com limitações documentadas.  
**Ambiente:** Docker local, PostgreSQL 18.7, Node 26.13.1 e pnpm 10.34.9.  
**Escopo executado:** medição representativa, separação sob demanda de telas do Admin, remoção de aviso Zod obsoleto, revisão de SEO/cache, recursos e checks focados. Sem migration, alteração de dados, configuração comercial ou entrega externa.

## Baseline e resultados

| Indicador | Baseline comparável | Resultado |
| --- | ---: | ---: |
| Admin — chunk principal de entrada, build `NODE_ENV=production` | 405,28 kB / 131,01 kB gzip | 518,68 kB / 163,33 kB gzip |
| Admin — rota Martial Arts, build de produção | 499,12 kB / 116,21 kB gzip | 163,99 kB / 44,98 kB gzip |
| Admin — telas sob demanda (novo) | telas agrupadas no chunk de 499,12 kB | chunks individuais, em geral 0,74–45,72 kB; maior tela: importação, 45,72 kB / 13,77 kB gzip |
| Automotive SSR `/` | build anterior concluído; sem baseline histórico de latência comparável | GET local 200, 113.183 bytes; 19–33 ms em 7 requisições dev aquecidas |
| Automotive SSR `/veiculos/` | sem benchmark histórico equivalente | GET local 200, 126.986 bytes; 14–25 ms nas 6 requisições aquecidas (primeira: 117 ms) |
| Martial Arts SSR `/` | sem benchmark histórico equivalente | GET local 200, 49.974 bytes; 15–30 ms em 7 requisições dev aquecidas |
| Martial Arts SSR `/modalidades/` | sem benchmark histórico equivalente | GET local 200, 42.106 bytes; 10–15 ms nas requisições aquecidas (primeira: 39 ms) |
| API `/health/ready` | evidência histórica: 1,6 ms isolado | 7 respostas HTTP 200, 1,5–2,3 ms, 78 bytes |

Os valores HTTP são medições de loopback no modo Docker de desenvolvimento, não Core Web Vitals nem benchmark de produção. Builds de Admin foram repetidos com o mesmo comando e `NODE_ENV=production`; o baseline foi produzido temporariamente com a versão original rastreada de `routes.tsx` e restaurada automaticamente ao final. Os valores não incluem `dist` dev nem React development runtime. O chunk principal cresceu 113,40 kB brutos (+28%) quando o mapa de módulos foi reorganizado, mas o Admin autenticado carrega o chunk de autenticação compartilhado dentro desse total e solicita somente a rota da organização ativa. A entrada autenticada comparável passou de 526,55 kB (405,28 + 121,27) para 518,68 kB (-1,5%). A rota Martial Arts caiu 67,1% em bytes gzip. Não comparar os 578,34 kB de um build anterior em ambiente de desenvolvimento com os builds de produção desta tabela.

## Otimizações implementadas

- [`routes.tsx`](../../apps/admin/src/modules/martial-arts/routes.tsx): as telas da organização Martial Arts agora são importadas por rota com `React.lazy`. Mantidos paths, condições de permissão e props. O boundary `Suspense` existente no roteador continua fornecendo o estado de carregamento. A mudança evita transferir classes, financeiro, loja, alunos, portal, avaliações e biblioteca quando a navegação atual não as usa.
- [`live.ts`](../../apps/martial-arts-web/src/lib/live.ts): `z.string().url()` substituído por `z.url()`, a API equivalente atual do Zod 4. Astro Check deixou de emitir o aviso de depreciação localizado nesse arquivo.

Não houve evidência que justificasse ajuste de SQL, índice, cache público de resposta, pool, limites de segurança ou otimização adicional de renders. `pg_stat_statements` não está instalado nos bancos locais e não há amostra de query lenta. O pool existente usa no máximo quatro conexões por processo, timeout de conexão de 1,5 s, timeout de statement de 1,5 s e query de 2 s. Não executei `EXPLAIN ANALYZE` sobre dados operacionais sem uma query lenta identificada.

## SEO e entrega de mídia

- **Automotive:** titles, descriptions, Open Graph e BreadcrumbList JSON-LD já estão presentes; canonical, `og:url`, imagem OG, robots e sitemap dependem do domínio/origem e do sinal explícito de indexação. No Docker local, `robots.txt` responde `200` e bloqueia `/admin` e `/api/`, sem anunciar sitemap quando indexação está desligada. `sitemap.xml` retorna 404 sem configuração publicamente indexável. Não alterei domínio, origin ou flag de indexação, pendentes do GOAL 12.
- **Estoque:** páginas públicas usam apenas registros publicados e não arquivados. Detalhe de veículo vendido continua disponível com estado/preço registrado e CTA de veículos semelhantes; botão de agendamento não é mostrado para veículo vendido. Rascunhos/arquivados não entram no catálogo. Falha de origem de conteúdo é apresentada como indisponibilidade, não como catálogo vazio.
- **Martial Arts:** títulos, descrições, OG, canonical condicional e `noindex,nofollow` estão no layout. `robots.txt` e `sitemap.xml` não existem (404 local); o `noindex` permanece em todas as páginas enquanto a origem e indexação pública aguardam GOAL 12. Não inventei horários nem dados institucionais. Não há JSON-LD específico do negócio.
- **Privacidade:** Portal responde `Cache-Control: private, no-store`; endpoints administrativos, formulários, páginas de conteúdo dinâmico, imagens privadas e mídia mantêm cache privado/no-store conforme a autorização. A mídia pública de branding já usa cache curto de cinco minutos com stale-while-revalidate. Não houve mudança de service worker ou de isolamento de cache do Portal.
- **HTML e imagens:** os templates usam `lang=pt-BR`, landmarks semânticos, textos alternativos e dimensões intrínsecas. Imagens secundárias usam lazy loading; heróis e imagem principal de veículo recebem prioridade. Vídeos usam `preload="none"`.
- **Admin/Portal/dev:** conteúdos administrativos não possuem indexação pública habilitada; o portal mantém `noindex` e sem cache. O Admin serve a SPA local protegida por sessão.

## Infraestrutura e limitações

Snapshot pontual de `docker stats --no-stream` durante atividade de build/servidores:

| Serviço | CPU no snapshot | Memória usada / limite visível |
| --- | ---: | ---: |
| PostgreSQL local | 0,14% | 86,96 MiB / limite do host 7,694 GiB |
| PostgreSQL `_test` | 0% | 191,7 MiB / limite do host 7,694 GiB |
| API | 0,11% | 246,5 MiB / limite do host 7,694 GiB |
| Automotive Web dev | 0,08% | 313,3 MiB / limite do host 7,694 GiB |
| Martial Arts Web dev | 124% durante inicialização | 213 MiB / limite do host 7,694 GiB |
| Admin dev | 0% | 143,5 MiB / limite do host 7,694 GiB |
| ClamAV | 0,03% | 983,5 MiB / 1,5 GiB |
| Worker de vídeo | 0,21% | 118,2 MiB / 1 GiB |
| Worker de análise PDF | 0,11% | 109,8 MiB / 512 MiB |

O snapshot de Martial Arts contém o custo de inicialização; builds transientes também apareceram em `docker stats` e foram encerrados ao completar os comandos. Os limites explícitos existentes de ClamAV, processamento de vídeo e análise PDF foram preservados. API, PostgreSQL e frontends não têm limite local explícito nos arquivos Compose avaliados; o limite mostrado é o host Docker, não recomendação de capacidade de produção. Produção precisa de orçamento de CPU/memória medido com carga concorrente, pool total multiplicado por processos e capacidade de PostgreSQL definida antes do GOAL 12. Não reduzi limites de scanning/FFmpeg nem alterei infraestrutura.

Fontes Admin usam três arquivos TTF de 380,66 / 708,92 / 759,72 kB no build; os navegadores só solicitam faces efetivamente usadas e não há ferramenta WOFF2 instalada na imagem disponível. Conversão/subsetting foi adiada para não introduzir dependência ou modificar a tipografia aprovada. A entrada Admin ainda excede o aviso de 500 kB (518,68 kB, 163,33 gzip); o custo residual merece reavaliação em execução de produção com profiling real. Não aumentei o limite do bundler nem escondi o aviso.

Na primeira execução de `astro check`, dois erros localizados em `PortalApp.tsx` apareceram junto à auditoria (prop `onSelect` ausente em `PortalHome` e referência possivelmente nula a `auth` no logout). A causa e a correção mínima estão registradas no adendo abaixo. O build de produção Astro passou antes e depois da correção. Avisos do plugin `vite:react-babel` sobre `esbuild`/`optimizeDeps.esbuildOptions` ainda permanecem; a origem é `@astrojs/react`/Vite, sem configuração direta de esbuild no projeto. Não atualizei dependências.

## Adendo final — erros Portal e promoção institucional

- **Prop `onSelect`:** o shell já controla a escolha de dependente e fornece `onStudentChange`; `PortalHome` não declara nem usa `onSelect`. Era uma prop obsoleta no ponto de chamada. Removida apenas essa prop; seleção pelo controle existente do shell permanece intacta.
- **Logout:** `auth` é anulável no estado React. O guard de renderização estreitava o tipo, mas o TypeScript não preservava esse estreitamento dentro da função assíncrona `logout`. O token CSRF agora é capturado num local constante após o guard e o logout segue enviando o mesmo cabeçalho.
- **Promoção Martial Arts:** não foi encontrada falha nullable remanescente. O endpoint serializa `description`, `externalUrl`, `posterAlt`, `posterUrl` e `playbackUrl` que podem ser `null`; o schema de [`live.ts`](../../apps/martial-arts-web/src/lib/live.ts) já aceita cada um deles. A resposta serializada sintética foi passada pelo `loadCrossPromotion()` real com todos esses campos nulos. A homepage local também retornou 200 e não exibiu a seção, conforme a configuração local existente desativada/sem vídeo publicado. Nenhuma configuração foi gravada.
- **Regressão focada:** `astro check` passou em 73 arquivos (0 erros/avisos/hints); build Astro passou. Permanecem avisos deprecatórios do `vite:react-babel`/Vite, fora do escopo. Nenhuma chamada financeira, regra de autorização, service worker/PWA, layout ou promoção Automotive foi alterada.

**Revalidação do addendum:** em Docker local, `docker compose --profile dev run --rm --no-deps martial-arts-web pnpm --filter @platform/martial-arts-web check` passou: 73 arquivos, 0 erros, 0 warnings e 0 hints. A saída ainda contém warnings Vite deprecatórios originados pelo plugin `vite:react-babel`; Astro Check não os classifica como diagnósticos do projeto.

## Validação executada

- Baseline e build final Admin no Docker com `NODE_ENV=production`; mapa de módulos confirma chunking de telas. `pnpm --filter @platform/admin check` passou.
- `pnpm --filter @platform/automotive-web build` passou.
- `pnpm --filter @platform/martial-arts-web build` passou. `astro check` executou e confirmou zero avisos de depreciação em `live.ts`, mas reportou os dois erros de Portal citados.
- Requisições locais repetidas às rotas públicas acima e à readiness da API: todas HTTP 200; Admin servido em `admin.localhost` respondeu 200. `robots.txt` Automotive 200; Portal HTML respondeu 200 com `no-store`; sitemap local indisponível sem configuração.
- `docker compose config --quiet` passou. Serviços locais avaliados estavam healthy no snapshot; nenhum banco, registro operacional, configuração comercial ou recurso externo foi modificado.
- `git diff --check` passou.

**Tempo e uso desta execução:** cerca de 10 minutos até a conclusão; contador da sessão GOAL consultado registrava 138.402 tokens cumulativos no momento da consulta (inclui histórico/continuações, não uma medição isolada desta etapa). Não foi definido orçamento de tokens.
