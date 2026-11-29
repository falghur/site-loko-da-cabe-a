# Estoque público Automotive

Astro renderiza a homepage, o catálogo e o detalhe sob demanda. No Docker local, o servidor consulta `http://api:3000` com o UUID de `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID`. A configuração recebe uma organização Automotive autorizada e independe de `AUTOMOTIVE_AUTH_ORGANIZATION_ID`. O site não seleciona uma organização pelo navegador. Configuração ausente ou inválida tem estado próprio, sem fallback demonstrativo.

A homepage solicita até três destaques publicados, prioriza disponíveis, permite reservados e omite vendidos. O catálogo usa 12 veículos por página. Busca, categoria, marca, modelo, preço em BRL, situação, ordenação e página ficam na URL. O servidor converte preços em centavos inteiros e rejeita intervalos invertidos. A API entrega somente a capa para listagens e a galeria ordenada para detalhes.

O detalhe publicado responde 200 mesmo se reservado ou vendido. Slug desconhecido e veículos privados retornam 404 quando a organização está configurada. Falhas da API retornam 503. As consultas têm timeout e a API é a fonte de verdade em cada requisição. As páginas de estoque, a entrega de fotos e o sitemap usam `no-store`.

A galeria usa miniaturas, variante média no quadro principal e variante grande sob demanda ao abrir o diálogo. A rota de fotos é limitada a UUIDs e variantes aceitos, aplica a organização configurada e faz a requisição exclusivamente à API interna. Ocultar ou arquivar o veículo revoga a entrega subsequente. [Operação de mídia](MEDIA_STORAGE.md)

O Compose local mantém indexação desabilitada. Uma origem HTTPS aprovada pode configurar canonical e Open Graph. O sitemap exige habilitação explícita e percorre apenas os veículos públicos. Os dados estruturados representam os breadcrumbs.

Detalhes de veículos também podem conter até 20 links manuais de publicações/Reels do Instagram. A tabela `platform.vehicle_social_links` é isolada por organização/veículo; somente os detalhes públicos de veículos publicados e não arquivados recebem esses links. Listagens não carregam essa coleção. O servidor aceita somente HTTPS em `instagram.com` ou `www.instagram.com` com caminho `/p/{id}` ou `/reel/{id}`, normaliza host, barra final e remove query/fragmento. Não busca o destino nem cria preview/embed. Links externos usam `noopener noreferrer`; o texto é escapado pelo template Astro. Mudanças passam a valer em requisições SSR subsequentes, sem cache da página.

[Bootstrap e primeira publicação autorizada](../../README.md#primeiro-veículo-autorizado)
