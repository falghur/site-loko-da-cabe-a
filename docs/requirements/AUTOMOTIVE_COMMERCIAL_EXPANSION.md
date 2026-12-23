# Expansão comercial Automotive — GOAL 14B

## Vídeos e depoimentos

No painel Automotive, use **Vídeos** para adicionar MP4 ou links de YouTube/Instagram suportados. Os arquivos MP4 ficam em fila: o upload retorna após persistir a mídia e o job, enquanto o worker FFmpeg processa um arquivo por vez. O worker aplica limite de 250 MiB de entrada, cinco minutos, saída até 1080p sem upscale, H.264/AAC, MP4 fast-start e poster WebP. Um erro fica visível na biblioteca e pode ser tentado novamente; jobs interrompidos expiram o lease e voltam à fila até o máximo de tentativas. Falhas ficam privadas.

Configure `MEDIA_STORAGE_ROOT` para armazenamento persistente local (o padrão do Compose é `/var/lib/platform/media`). Cada negócio usa subdiretório próprio. O volume não deve ser removido durante operação: vídeos originais, versões processadas e posters ocupam disco; acompanhe o espaço em `platform.video_media` e no volume. O processamento usa rede Docker interna, até 2 CPUs e 1 GiB de memória, com temporários em tmpfs. Faça backup de arquivos e bancos juntos. Produção/R2 não está configurada por este GOAL.

## Galeria pública — GOAL 14B.2

`/videos/` reúne apenas mídias prontas, publicadas e autorizadas. As categorias são Depoimentos, Veículos, O que vem por aí e Institucional. Vídeos podem ser independentes ou permanecer associados a veículo, depoimento, chegada ou promoção pelos menus já existentes; mudar um vínculo não duplica nem envia novamente o arquivo. O painel controla categoria, ordem, destaque, inclusão na galeria e permissão para aparecer na página inicial. A página inicial mostra até três vídeos elegíveis e mantém as seções contextuais de depoimentos, chegadas e promoção. A migration `automotive/014_video_gallery.sql` adiciona metadados com valores padrão e conserva a presença na home dos vídeos que já estavam publicados.

Envie somente conteúdo próprio ou com autorização. A confirmação de publicação é obrigatória para pessoas identificáveis. Não baixe nem copie mídia de Instagram ou YouTube. Links externos abrem em nova aba como fallback; o site não busca URLs externas no servidor nem inicia players de terceiros automaticamente.

Em **Depoimentos**, associe um vídeo pronto, preencha título e opcionalmente nome/descrição, depois autorize e publique. Depoimentos não exigem cadastro em leads. O bloco público fica oculto quando não houver conteúdo publicado autorizado. Para associar vídeos ao veículo, abra a ficha do veículo e use **Vídeos do veículo**; a biblioteca e a galeria de fotos seguem separadas.

## Próximas chegadas e conversão

Crie teasers em **O que vem por aí**; marca/modelo, preço, previsão e descrição podem ficar pendentes. Salve primeiro para liberar upload de fotos e seleção de vídeos. Fotos pedem texto alternativo e confirmação de autorização. Publicação aparece em `/o-que-vem-por-ai/` e não altera o estoque existente. Leads ficam associados à chegada.

Quando o veículo chegar, use **Converter em veículo rascunho**. A conversão é idempotente e reutiliza as referências de fotos autorizadas e vídeos; não duplica os bytes das fotos. Leads preservam a origem e a chegada, ganham vínculo ao veículo convertido, aparecem na ficha desse veículo e podem ser filtrados pela listagem de interessados. O registro da chegada continua disponível e pode ser arquivado depois. Complete os campos exigidos no fluxo normal do estoque antes de publicar o veículo.

## Agendamento de visitas

Em **Agendamentos**, configure dias ISO (1=segunda, 7=domingo), abertura/fechamento, duração, antecedência, horizonte, capacidade e datas bloqueadas. Horários usam `America/Sao_Paulo`. Solicitações públicas são pendentes; confirmar ou reagendar verifica novamente disponibilidade e capacidade. O painel mantém histórico de mudanças e atalhos de contato; não envia mensagens. Agendamentos manuais são permitidos mesmo com formulário público desativado.

## Cross-promotion institucional

Em cada módulo há **Promoção institucional**. Configure texto, destino e vídeo pertencente àquela organização. O bloco só aparece quando habilitado e o vídeo está pronto, publicado e autorizado. Começa desligado; não use vídeos encontrados nos perfis oficiais sem autorização específica. Localmente, informe os destinos `http://localhost:4321/` e `http://localhost:4322/` em cada contexto, se necessário. Configure as origens próprias antes de produção.

## Migrations e permissões

As migrations `core/011`, `automotive/009–013` e `martial-arts/032–034` são aditivas. A 012 preserva o vínculo entre leads e veículos após conversão; a 013 permite snapshots consistentes quando esse vínculo existe. Os papéis Automotive manager e Martial Arts owner precisam das permissões de módulo correspondentes; provisionamento é explícito e idempotente. Não conceda a permissão de avaliação sensível como efeito colateral. Revise `docs/ASSET_SOURCES.md` antes de qualquer publicação comercial.

## Validação local

As integrações PostgreSQL em banco descartável `_test` cobrem capacidade concorrente e transições de visitas, autorização de publicação e isolamento de vídeos/depoimentos/promoções, além de teaser, foto, lead e conversão concorrente para rascunho com mídias reaproveitadas. Chromium autenticado em fixture verificou confirmar/reagendar/cancelar visitas, criação/edição/publicação/retirada/remoção de vídeo externo, gestão e autorização de depoimento, habilitar/retirar cross-promotion, além de criar/publicar teaser, enviar interesse pelo site, conferir o lead e arquivar o anúncio. O worker FFmpeg foi exercitado com MP4 sintético e range playback; o site foi conferido com fallback de link externo e sem carregar player antes da interação. Não se publica fixture no banco operacional. Para ativar o agendamento público é necessário salvar horários no painel; sem configuração, `/agendar-visita/` exibe indisponibilidade e responde HTTP 503. O ciclo de upload MP4, retry e substituição não foi exercitado de ponta a ponta no navegador.

## GOAL 21 · gestão comercial

O [guia operacional](../GOAL_21_RELATORIO.md) detalha atribuição, perfil, revisão de duplicidades, agenda, propostas, troca, confirmação de venda, correções, custos e controle de entrega. O histórico incremental usa platform.commercial_records com revisão por organização, tipo e identificador. A projeção commercial_current mantém a revisão corrente. A confirmação inclui estoque e negociação na mesma transação. A reversão preserva os lançamentos e exige aprovação específica. As seleções adicionais de visita ficam em platform.visit_vehicles. Uma visita não bloqueia o estoque.
