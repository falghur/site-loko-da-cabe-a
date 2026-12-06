# GOAL 17E.3 — capturas Chromium

Capturas do Admin local autenticado na organização `Martial Arts Smoke`. Cada tela abaixo tem variantes em 1440, 768 e 390 px nos temas claro e escuro. As capturas preservam os dados reais da tela; nomes, contatos e imagens potencialmente identificáveis foram desfocados apenas na imagem exportada.

| Tela | Prefixo dos arquivos |
| --- | --- |
| Produtos e formulário organizado | `produtos-` |
| Avisos e público-alvo | `avisos-` |
| Preferências automáticas e push | `notificacoes-` |
| Contas e vínculos do portal | `portal-contas-` |
| Geração de convite | `portal-convites-` |
| Vídeos institucionais | `videos-` |
| Galeria institucional | `galeria-` |
| Dados e publicação da escola | `dados-escola-` |

Exemplos: [produtos desktop claro](produtos-1440-light.png), [avisos mobile claro](avisos-390-light.png), [notificações desktop claro](notificacoes-1440-light.png), [portal mobile escuro](portal-contas-390-dark.png), [vídeos tablet claro](videos-768-light.png) e [galeria mobile escuro](galeria-390-dark.png).

`validation.json` registra as 13 rotas abertas, as abas percorridas, a prévia de público somente leitura, os formulários visíveis e a medição de `scrollWidth`. Resultado: 48 capturas e zero overflow de página. Os formulários de gravação, convites, estoque, vendas, publicação e preferências foram deixados sem envio.
