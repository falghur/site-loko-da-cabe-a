# Carbono · Guara Motors

> Registro histórico. As rotas de prévia foram retiradas após a aprovação do layout.

Proposta local em `/laboratorio/carbono/`. A home publicada continua na rota original.

## Análise da referência

As oito páginas de `guara-prototipo` foram abertas em Chromium em 1440 e 390 px. Nenhuma apresentou rolagem horizontal. No desktop, títulos internos chegavam a 92 px e o hero a 101 px. No celular, os títulos recuavam para 40–45 px e a navegação mudava para menu recolhível. O HTML separa hero em dois planos, busca junto à imagem, categorias em faixa e módulos de Radar, chegadas, institucional e vídeos. Estoque usa grades e filtros laterais, ficha usa mídia à esquerda e preço à direita, e as demais telas usam painéis com bordas finas. A geometria angular, as linhas de construção e o contraste azul industrial orientam a direção. O JavaScript original usa dados fixos, filtros em memória, agenda e envio simulados e um player sem reprodução.

## Adaptação

A proposta preserva a composição assimétrica do hero, dá espaço exclusivo à fotografia e usa uma grade industrial com planos angulares. A navegação reutiliza os componentes do site, com acabamento mais reto. A busca fica encaixada logo após o hero. Estoque usa menos molduras, títulos internos são menores e a cor de acento se adapta ao tema. O logo vem das variantes oficiais e mantém a precedência do logo enviado pela organização. O hero conserva a foto institucional configurada e o fallback atmosférico identificado. Os veículos usam as fotos do catálogo existente, com os fallbacks já disponíveis.

O diretório Carbono encaminha internamente a renderização às páginas Astro existentes, preservando consultas, filtros, paginação, fichas, regras de agendamento, consentimento, estados e reprodução. Os links e formulários GET são direcionados à prévia no navegador. Ações POST continuam nos endpoints originais. Nenhum código de simulação, SVG de veículo, valor ou cadastro do ZIP entra no projeto. A prévia é exclusiva do servidor de desenvolvimento, usa cache desativado e marcação noindex.
