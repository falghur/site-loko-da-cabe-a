# GOAL 18B — Auditoria de imagens institucionais (antes de implementação)

**Ambiente auditado:** Docker local; leitura das telas públicas configuradas e inspeção dos contratos Admin/API/schema. Nenhum registro, imagem ou configuração foi alterado durante esta auditoria.

## Recursos existentes

| Área | Configuração/Admin existente | Uso público e controles |
| --- | --- | --- |
| Martial Arts — hero da homepage | `school_settings.homepage_text` é texto; não há campo de imagem do hero. | O hero atual é tipográfico e usa a superfície aprovada da Direção 3. Uma imagem escolhida para modalidade pode aparecer no bloco de modalidades, não como fundo do hero. |
| Martial Arts — Sobre a escola | Introdução, história, filosofia e valores são configuráveis em Dados da escola; não existe imagem vinculada à seção. | A página Sobre renderiza somente texto. A galeria institucional é uma seção separada. |
| Kung Fu Adulto, Kung Fu Infantil e Krav Maga Bukan | O editor de modalidades tem `photoMediaId` e permite selecionar mídia já publicada na galeria. Não há upload separado por modalidade. | Quando atribuído, a mídia aparece na home e na ficha da modalidade. A foto é referenciada pela organização e recebe texto alternativo associado. O emblema oficial Bukan do GOAL 18A permanece separado dessa foto. |
| Instrutores | O editor permite selecionar uma foto publicada da mesma galeria por `photoMediaId`; telefone/e-mail continuam privados. | A foto aparece nos cards públicos quando o perfil está publicado. |
| Aula experimental | Dados da escola controlam disponibilidade e texto de contato; não há imagem própria para a seção. | O formulário aparece apenas quando a opção está habilitada; a seção atual é textual. |
| Galeria Martial Arts | Upload JPEG/PNG/WebP de até 12 MiB, texto alternativo obrigatório, confirmação de autorização de uso público, preview de itens existentes, edição de alt/ordem/publicação e remoção confirmada. Itens começam como rascunho. | Mídia pública exige imagem publicada e escola publicada. A home mostra as primeiras três em ordem; `/galeria/` mostra a coleção. Upload produz `main`, `medium` e `thumb` WebP. |
| Automotive — homepage | Dados comerciais controlam título, apoio e descrição institucional. Imagens têm slots `logo`, `hero` e `institutional`. | O hero e a seção Sobre leem os respectivos slots e usam fallbacks locais; texto alternativo acompanha o arquivo. A imagem herói usa `object-fit: cover` no layout. |
| Automotive — visita/agendamento | O Admin tem configuração operacional de horários, mas não slot de imagem próprio. A página usa a logo organizacional no cabeçalho/rodapé. | Sem imagem de agendamento dedicada; formulário e título seguem o layout existente. |
| Automotive — conteúdo institucional | Um slot `institutional` alimenta a seção Sobre da homepage; textos vêm de `institutionalDescription`. | Não há posicionamentos independentes adicionais para outras seções institucionais. Vídeos de promoção cruzada e mídias de veículos/chegadas têm seus próprios fluxos e ficam preservados. |

## Processamento, publicação, autorização e referências

- O processador compartilhado valida conteúdo real JPEG/PNG/WebP, limite de 12 MiB e 40 megapixels, remove metadados, corrige orientação, normaliza sRGB e cria WebP com largura/altura máximas de 1920, 960 e 320 px sem ampliação. Preserva a proporção; não há ferramenta de crop/focal point no Admin. CSS das páginas pode usar `object-fit: cover` para os cards e seções.
- Automotive é separado por `organization_id`; a tela usa `automotive.settings.manage`, registro de ator/revisão e autorização de publicação. Cada slot é único por organização. A substituição publica novos objetos antes da transação e limpa os antigos após o commit; remoção limpa variantes daquele registro. Upload já tem verificação de alt, tipo/tamanho e confirmação de autorização.
- Martial Arts é separado por organização e usa `martial_arts.content.manage` nas mutações e `content.read` para leitura. Upload e mudança de estado registram eventos em `school_content_events`. As referências modalidade/instrutor e variantes têm FKs compostas por organização com `ON DELETE RESTRICT`. A remoção da galeria é lógica (`removed_at`), despublica o arquivo e conserva linhas/variantes e referências históricas; endpoints públicos deixam de servi-lo. A reconciliação existente relata referências ausentes, tamanhos divergentes e arquivos não referenciados. Não há exclusão física automática de mídia removida.
- Em ambos os negócios, o pipeline otimiza/resiza sem recorte destrutivo; o recorte visual é responsabilidade do layout. Não existe escolha de ponto focal.

## Lacunas estruturais reportadas antes de implementação

Os três usos institucionais Martial Arts (hero, Sobre e aula experimental) não possuíam relação persistida com a galeria. Automotive não possui slot `visit`. A lacuna Martial Arts foi reportada antes da implementação e fechada reutilizando a galeria existente, sem novo storage, processador ou permissão. O slot Automotive `visit` permanece fora do escopo implementado; o agendamento local está desativado e não foi alterado.

Não existe conteúdo real autorizado fornecido para criar novas imagens. A escola local tem uma galeria publicada, duas modalidades e um perfil de instrutor sem fotos vinculadas; a leitura pública da organização não imprimiu nomes nem dados pessoais. Automotive retornou configuração pública nula e nenhuma imagem institucional configurada. O agendamento Automotive local está desligado; o endpoint público de settings respondeu 200 com `enabled=false`, e a página atual responde 503 para indicar indisponibilidade, sem alterar sua configuração.

## Evidência local somente leitura

- Martial Arts local: homepage, Sobre, modalidades, detalhe Bukan, professores, contato e galeria responderam HTTP 200. Imagens renderizadas tinham `alt`; URLs de imagem observadas responderam HTTP 200. O conteúdo da organização indicou 2 imagens publicadas na galeria, 2 modalidades sem foto atribuída e 1 instrutor sem foto.
- Automotive local: homepage, contato e próximas chegadas responderam HTTP 200; imagens renderizadas tinham `alt` e os recursos observados responderam HTTP 200. A página de agendamento respondeu HTTP 503 porque a agenda local está desativada, não por falha do pipeline de imagem.
- Evidência histórica reaproveitada: GOAL 14A validou upload, otimização, remoção, autorização, isolamento organizacional, revisão/conflito e atualização pública de logo/hero/institucional em `automotive_test` e Chromium autenticado em fixture isolada. `FINAL_ACCEPTANCE.md` registra upload, publicação, variants e isolamento da galeria Martial Arts; integração E2E anterior usou somente dados sintéticos.

## Dimensões recomendadas e conteúdo que falta

O sistema limita cada lado processado a 1920 px e mantém o enquadramento da origem. Para hero e seções largas, enviar fotografia horizontal próxima de 16:9, idealmente 1920×1080 ou maior sem exceder 40 MP. Para cards de modalidade, instrutor e galeria, preferir 4:3 ou retrato coerente com o tema e ao menos 960 px no lado maior. JPEG/WebP são adequados para foto; PNG para arte com bordas definidas. Informar alt objetivo e confirmar autorização antes de publicar.

Faltam, se a proprietária quiser preencher os novos slots: fotos autorizadas da escola para o hero, seção Sobre e aula experimental; fotos atuais autorizadas para cada modalidade e instrutores; e uma foto real autorizada da concessionária para a área de agendamento. Não usar imagem de estudante identificável, especialmente menor, sem autorização específica. Não criar conteúdo ilustrativo ou baixar publicações sociais.

## GOAL 18B — implementação e validação local

- Migration Martial Arts `063_school_section_images.sql` adiciona três UUIDs opcionais em `platform.school_settings` e FKs compostas por organização para `school_media`, com `ON DELETE RESTRICT`. Campos antigos permanecem nulos e não houve alteração de mídia, publicação ou associação existente.
- Dados da escola no Admin permite escolher uma imagem já publicada na galeria para hero, Sobre e aula experimental. O texto alternativo continua sendo o `alt` da mídia. Seleção cruzada por organização é rejeitada pela validação de servidor/FK; imagem removida/indisponível não é exposta no contrato público e a página preserva seu fallback.
- O endpoint público entrega `sectionImages` somente pela lista de mídia publicada da própria escola. Hero, Sobre e aula experimental mostram a variante principal com alt e dimensões; modalidade e instrutor usam o alt cadastrado na galeria. Crop/focal point continuam não configuráveis; o CSS aplica `object-fit: cover` nas seções que recortam visualmente.
- Migration foi executada em `martial_arts_test` dentro de transação verificada e revertida: 3 colunas, 3 FKs esperadas e sem linhas de settings no banco isolado. Localmente, migration 063 aplicada pelo runner depois de confirmar 062 aplicada; sem outras migrations. Resposta pública da organização local HTTP 200 confirmou contrato das três seções e 0 imagens associadas, portanto fallback ativo. Homepage, Sobre, Contato, Modalidades e Professores locais responderam HTTP 200. Checks TypeScript do Admin e Astro check passaram; a checagem API foi repetida após correção de inferência do campo nullable.
- O papel runtime existente já possui SELECT e UPDATE nas três novas colunas por grants de tabela; `has_column_privilege` confirmou isso localmente. Nenhum grant ou permissão foi alterado.
- Nenhum arquivo ou conteúdo sintético foi criado. Nenhuma imagem existente foi associada/alterada. Upload/publicação e inspeção visual Admin autenticada não foram repetidos por falta de necessidade/credencial nesta etapa; a tela compila e permanece sujeita à revisão autenticada de GOAL 18C. Todos os serviços Docker de desenvolvimento permaneceram em execução e saudáveis no check final.
- Limitação restante: Automotive não possui imagem dedicada para agendamento; essa configuração permanece ausente. Não se afirma validação de imagem associada em tela pública, pois a organização local não tem mídia ligada aos três novos espaços.
