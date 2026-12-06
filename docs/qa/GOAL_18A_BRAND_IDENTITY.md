# GOAL 18A — Integração das marcas oficiais

**Status técnico:** integração concluída; aprovação visual manual pendente.

## Originais e variantes

Os seis JPEGs recebidos em `logos-oficiais.zip` foram extraídos sem alteração para `docs/assets/brand-originals/`. Os arquivos permanecem com os nomes originais do WhatsApp. As dimensões e a leitura visual confirmaram o seguinte mapeamento:

| Marca/uso | Original preservado | Variante preparada |
| --- | --- | --- |
| Shen Zhen Tao, arte clara | `WhatsApp Image 2026-12-05 at 17.50.48.jpeg` (1024×1280) | `shen-zhen-tao-light` |
| Shen Zhen Tao, arte escura | `WhatsApp Image 2026-12-05 at 17.50.49.jpeg` (1122×1402, fundo preto) | `shen-zhen-tao-dark` |
| Krav Maga Bukan, vertical | `WhatsApp Image 2026-12-05 at 17.50.49 (1).jpeg` (991×1280) | `krav-maga-bukan-vertical` |
| Krav Maga Bukan, composição horizontal | `WhatsApp Image 2026-12-05 at 17.50.50.jpeg` (1280×586) | `krav-maga-bukan-horizontal` |
| Guara Motors, arte escura | `WhatsApp Image 2026-12-05 at 17.50.50 (1).jpeg` (1080×920) | `guara-motors-dark` |
| Guara Motors, arte clara | `WhatsApp Image 2026-12-05 at 17.50.50 (2).jpeg` (1024×1280) | `guara-motors-light` |

Os recortes removem margens externas uniformes quando a inspeção visual permitiu fazê-lo sem cortar o desenho. O Bukan vertical mantém o quadro completo porque o emblema alcança as bordas; os dois desenhos Bukan continuam disponíveis. Símbolos Shen (círculo/personagem) e Guara (lobo) são recortes das regiões de símbolo dos originais. Não foi criado símbolo separado Bukan porque o selo integra ornamentos e texto. Não foi removido fundo por transparência: o JPEG não oferece uma máscara confiável e os fundos fazem parte da arte. PNG é exportação sem perda adicional após decodificação; WebP foi exportado em qualidade 94. Não houve vetor, redesenho, IA ou aumento acima da resolução de origem.

Arquivos preparados:

- `apps/martial-arts-web/public/branding/`: Shen claro/escuro e símbolos claro/escuro, cada um em PNG e WebP; Bukan vertical e horizontal, PNG e WebP.
- `apps/martial-arts-web/public/favicon.png`: favicon 64×64 com o símbolo Shen; o fundo original foi preservado.
- `apps/martial-arts-web/public/portal/icon-192.png`, `icon-512.png` e `icon-512-maskable.png`: ícones do Portal; o maskable mantém o símbolo dentro da safe area central.
- `apps/automotive-web/public/branding/`: logos e símbolos Guara claro/escuro, PNG e WebP.
- `apps/admin/public/branding/`: logos Guara e Shen em WebP para o seletor e a navegação da organização.
- `apps/martial-arts-web/public/images/shen-zhen-logo.webp`: arte Shen clara usada por certificados novos; emissão ajustada para preservar proporção no quadro. Certificados já emitidos não foram alterados.

## Integração e isolamento por organização

- Automotive usa o logo configurado pela organização quando existe. O fallback oficial só é escolhido para Guara Motors e o alias local Automotive Smoke; os nomes das organizações permanecem inalterados. Organizações desconhecidas continuam sem logo oficial forçado. Páginas públicas com superfícies claras usam a arte clara; o hero escuro usa a variante escura.
- Martial Arts usa Shen Zhen Tao como identidade escolar geral em cabeçalho, rodapé, área de login/Portal e ícone PWA. O Portal alterna os símbolos conforme o tema interno e os cabeçalhos privados respondem ao tema do sistema.
- Bukan aparece somente quando a modalidade carregada é identificada como Krav Maga/Bukan. A escola mantém Shen como identidade principal.
- A função `organizationBrand` do Admin mapeia apenas nomes conhecidos: Guara Motors/Automotive Smoke e Shen Zhen Tao/Martial Arts Smoke. Tema claro/escuro seleciona a arte apropriada. Antes da seleção e para organizações não mapeadas, a marca genérica da plataforma permanece.
- A configuração Automotive existente, conteúdo institucional, associações, organizações, regras de publicação e histórico de certificados foram preservados.

## Promoção institucional Martial Arts

A correção já existente foi verificada como regressão: o `LEFT JOIN` retorna `videoTitle`, `videoState` e `videoPublished` nulos quando não há vídeo associado; o contrato do Admin Martial Arts aceita esses valores nulos. Chromium autenticado na organização local observou GET HTTP 200, campos sem associação renderizados, sem alerta e sem vídeo selecionado. O contrato Automotive permanece estrito. A configuração não foi modificada.

## Validação local e evidência

As capturas foram feitas em Chromium contra os serviços web locais reais:

- Automotive: `docs/screenshots/goal18a/automotive-home-desktop.png`, `automotive-home-mobile.png`.
- Site Martial Arts e modalidade: `martial-home-desktop.png`, `martial-home-mobile.png`, `martial-modalities-desktop.png`, `martial-modalities-mobile.png`, `bukan-modality-desktop.png`, `bukan-modality-mobile.png`.
- Login do Portal: `portal-login-light-desktop.png`, `portal-login-dark-mobile.png`.
- Portal autenticado: `student-portal-brand-desktop-light.png`, `student-portal-brand-mobile-light.png`, `student-portal-brand-desktop-dark.png`, `student-portal-brand-mobile-dark.png`.
- Admin: `admin-generic-login-desktop.png` confirma a identidade genérica antes de selecionar organização. A imagem de organização no Admin está implementada em claro/escuro, mas uma captura autenticada do seletor/organização com a nova marca não foi obtida nesta sessão porque não havia uma sessão ou credencial Admin autorizada disponível; não foi criado usuário nem contornada autenticação.

Os roteiros Chromium confirmaram resposta local, carregamento das imagens e ausência de overflow horizontal nas larguras testadas. A captura móvel da modalidade Bukan foi refeita após corrigir a regra de proporção do card; emblema completo, `object-fit: contain` e proporção original são verificados pelo roteiro. As capturas Portal incluem claro/escuro e desktop/mobile. Não foram enviados dados nem mensagens externas.

No Automotive local, Chromium observou a homepage em HTTP 200 com favicon resolvido para `/branding/guara-motors-symbol-dark.webp` (HTTP 200, `image/webp`); a variante clara também retornou HTTP 200. Na escola, favicon PNG, manifest e ícones 192/512/maskable retornaram HTTP 200 com MIME esperado. A verificação foi somente leitura.

Checks/builds focados executados nesta retomada: `docker compose config --quiet`; `pnpm --filter @platform/martial-arts-web check` (74 arquivos, zero erros/avisos/dicas); `pnpm --filter @platform/martial-arts-web build` (sucesso). Automotive check/build, Admin check/build e API build tinham passado no checkpoint anterior; estes não foram repetidos. A configuração Docker e os serviços locais estavam saudáveis. O build Astro mostra avisos do Vite sobre opções esbuild depreciadas, sem falhas.

## Limitações e aceite

Huashu Design não estava disponível na sessão; a integração seguiu o sistema aprovado e não propôs nova direção. A transformação mantém fundos opacos dos JPEGs. A organização Admin selecionada ainda precisa de captura visual com uma sessão local autorizada. A aparência final, inclusive legibilidade e preferência visual, permanece para aprovação manual da proprietária.
