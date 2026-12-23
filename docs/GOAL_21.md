# Guara Motors · GOAL 21

O GOAL 20 consta como disponível localmente com aprovação operacional e visual pendente. Auditoria inicial do Automotive até a migration 019. GM-19, GM-20, GM-21 e GM-22 ficam fora do escopo.

|Etapa|Ideia|Área|Base e dependência|Lacuna inicial|Implementação|Teste|Visual|Limites|
|---|---|---|---|---|---|---|---|---|
|21A|GM-01|Favoritos|Cards e ficha|Guardar e consultar identificadores|Garagem, ações no card e na ficha|Teclado, seleção, reconsulta|[Tela](screenshots/21/favoritos-390-dark.png)|Até 60 por navegador|
|21A|GM-02|Comparador|Ficha pública|Até três e diferenças|Diferenças e ações por veículo|Comparação com dois veículos|[Tela](screenshots/21/comparar-768-dark.png)|Até três, campos condicionais|
|21A|GM-03|Busca guiada|Filtros SSR|Perfil e critérios objetivos|Perfil orienta filtros do catálogo|Escolha familiar em seis contextos|[Tela](screenshots/21/busca-768-light.png)|Uso gera orientações, sem inferir aptidão|
|21A|GM-29|Recentes|Slug público|Limitar, desativar e limpar|Ordem por consulta e controle local|Retomada e desativação|[Tela](screenshots/21/favoritos-390-dark.png)|12 identificadores, sem sincronização|
|21B|Presença|Presença física|Estado comercial|Separar liberação, localização e histórico|Localização, permissão, previsão e revisões|HTTP com filtros, reserva, venda e suspensão|[Tela](screenshots/21/presenca-1440-light.png)|Confirmação manual, chegando não garante visita|
|21B|GM-05|Transparência|Ficha|Informação verificada|Sete estados documentais e nota pública|Projeção sem nota interna|[Tela](screenshots/21/ficha-1440-dark.png)|Equipe valida evidências e redação|
|21B|GM-06|Showroom|Galeria, gestos e vídeos|Zoom e categorias|Galeria com grupos, zoom e vídeos|Arraste, contador e zoom|[Tela](screenshots/21/ficha-1440-dark.png)|Gesto emulado com ponteiro|
|21B|GM-07|Novidades|Publicação|Janela configurável|Novas publicações separadas dos destaques|Filtro e SSR|[Tela](screenshots/21/inicio-1440-light.png)|Janela inicialmente desligada|
|21B|GM-08|Reduções|Preço e Radar|Evidência e filtro|Revisão de preço, filtro e Radar específico|Redução e correspondência|[Tela](screenshots/21/ficha-1440-dark.png)|Sem reconstrução retroativa|
|21B|GM-12|Coleções|Catálogo|Curadoria publicada|Seleção por slugs, categoria e câmbio|Filtro da coleção e vitrine|[Tela](screenshots/21/inicio-1440-light.png)|Até seis coleções consultadas na home|
|21B|GM-18|Checklist|Validação de estoque|Revisão e prévias|Requisitos existentes e seis modos de prévia|Publicação HTTP e abertura da ficha|[Tela](screenshots/21/presenca-1440-light.png)|Prévias aproximadas no painel|
|21C|GM-09|Central Radar|Link individual|Edição e correspondências|Gestão pelo link privado individual|Token inválido, edição, pausa, retomada e cancelamento|[Tela](screenshots/21/radar-390-dark.png)|Sem agrupamento pelo telefone|
|21C|GM-10|Atendimento|Contatos|Assuntos|Assunto e contexto na ficha|Formulário aberto e lead gravado via HTTP|[Tela](screenshots/21/troca-390-light.png)|Sem confirmação de entrega externa|
|21C|GM-11|Visitas|Capacidade e agenda|Seleção múltipla revalidada|Seleção, vínculo e nova validação|Dois veículos, conflito e confirmação|[Tela](screenshots/21/agenda-390-light.png)|Até dez, sem reserva|
|21D|GM-13|Funil|Leads|Etapas auditadas|Funil com vendedor e revisões|Mudança de etapa, fechamento exclusivo|[Tela](screenshots/21/funil-390-dark.png)|Colunas da página atual|
|21D|GM-14|Perfil|Contatos e visitas|Vínculos explícitos|Linha do tempo e revisão de vínculos|Histórico, rejeição de ID inválido e opt-out|[Tela](screenshots/21/perfil-1440-light.png)|Sem unificação automática, 100 revisões recentes|
|21D|GM-15|Agenda|Atendimento|Tarefas|Agenda, prazos, atribuição e avisos|Criação de tarefa, painel|[Tela](screenshots/21/funil-1440-light.png)|Avisos internos, sem disparo|
|21E|GM-04|Troca|Formulário|Solicitação opcional|Solicitação opcional e imagens privadas|Foto processada, acesso negado e formulário|[Tela](screenshots/21/troca-390-light.png)|Requer ativação|
|21E|GM-25|Propostas|Preços|Versões e acesso privado|Versões, prévia, link e impressão|Saldo, revogação, expiração, PDF|[Tela](screenshots/21/proposta-390-dark.png)|PDF pelo navegador|
|21E|GM-26|Avaliação|Estoque|Inspeção e aquisição|Inspeção com justificativa e aquisição confirmada|Duas revisões e rascunho único|[Tela](screenshots/21/perfil-1440-light.png)|Completar catálogo e foto antes de publicar|
|21E|GM-27|Preparação|Veículos|Etapas independentes|Etapa, pendência, responsável e prazo|Preparo e apresentação independente|[Tela](screenshots/21/presenca-1440-light.png)|Responsável operacional em texto|
|21E|GM-28|Vendas|Transição comercial|Preço efetivo e entrega|Fechamento transacional e revisão|Concorrência, correção e novo fechamento|[Tela](screenshots/21/funil-1440-light.png)|Recebimento declarado, sem conciliação|
|21F|GM-16|Indicadores|Painel|Presença e permanência|Operação e permanência por data real|Indicadores e filtros HTTP|[Tela](screenshots/21/painel-1440-light.png)|Dez primeiros por entrada|
|21F|GM-17|Custos|Veículos|Correções e resultado|Custos em centavos e resultado bruto|Correção, valor efetivo, sigilo e reversão|[Tela](screenshots/21/presenca-1440-light.png)|Equipe confere completude|
|21G|GM-23|Entregas|Depoimentos|Consentimento e venda|História por venda entregue e autorizada|Publicação, retirada e segunda venda|[Tela](screenshots/21/entregas-768.png)|Reutiliza capas do estoque e depoimentos autorizados|
|21G|GM-24|Guia Guara|Mídia|Artigos revisados|Artigos e links publicados|Publicação rejeitada sem autorização e leitura|[Tela](screenshots/21/guia-1440-light.png)|Sem artigos provisionados|
|21G|GM-30|Mobile|Catálogo SSR|Ações, filtros e retorno|Busca, controles e retorno no catálogo SSR|Dimensões, temas, foco e filtros|[Tela](screenshots/21/estoque-390-light.png)|Sem homologação em aparelho físico|

## 21A

Garagem local limitada por lista, reconsulta de fichas publicadas, comparação e busca por combustível e transmissão. Checks API e Astro concluídos. A seleção usa a agenda da 21C.

## 21B

Estoque com ficha de presença e preparação, revisões, transparência, zoom, coleções e filtros. A primeira publicação define a janela de novidades, inicialmente desligada. Apenas mudanças de preço registradas entre versões publicadas e disponíveis produzem redução. Checks do Admin, API e site. A comparação de 43 conjuntos de dados preexistentes passou nas migrations 020 e Core 023.

## 21C

Gestão individual do Radar por segredo no fragmento, preferências e critérios, redução vinculada a slug e bloqueio de reativação sem verificação. Visitas com até dez veículos, histórico por ID e confirmação condicionada a nova consulta. A 021 acrescentou uma tabela vazia, os 43 conjuntos anteriores permaneceram idênticos. Checks dos três aplicativos passaram após ajuste de tipo em Filters.

## 21D

Funil a partir de interessados, tarefas com prazo, etapas e atribuição por organização. Comparações de contatos geram sugestões de revisão. Sem fusão automática. Checks do Admin e API passaram.

## 21E

Troca opcional no formulário de interessado, inspeção e rascunho sob confirmação, proposta versionada, impressão pelo navegador e fechamento transacional. Checks nos três workspaces passaram. A preparação usa a ficha independente da 21B.

## 21F

Painel de operação, permanência dependente da data explícita, preço de venda confirmado, custos auditados e resultado bruto calculado sem adicionar recebimento nem troca. Checks de API e Admin passaram.

## 21G

Guia e entregas com texto sem HTML, autorização explícita, mídia publicada e retirada. Busca rápida e filtros no celular. API, painel e site passaram nos checks, testes unitários e builds iniciais. Na regressão, o teste da vitrine detectou veículos recentes entre os destaques. As listas foram separadas.

## 21H

[Relatório de homologação, operação e limites](GOAL_21_RELATORIO.md). As capturas indicam a tela de referência de cada fluxo. As ações internas, inclusive correções financeiras, têm evidência própria nos testes HTTP. Aprovação visual e liberação operacional pendentes.
