# Radar de Veículos

O formulário público em `/radar/` recebe buscas sem conta. O proxy injeta a organização do site e encaminha a solicitação autenticada pela ponte interna. O consentimento explícito para avisos fica associado à versão do texto, à origem e ao horário do cadastro. A API grava o telefone no formato internacional e retorna um link privado de cancelamento. O token fica no fragmento do link e só seu HMAC é persistido. O cancelamento pelo link remove nome, telefone, preferências e credencial de acesso do cadastro.

O Radar compara veículos publicados, disponíveis e com capa verificada. Uma correspondência exata satisfaz todos os critérios informados. Com consentimento para semelhantes, marca, modelo e versão podem diferir. Tipo, preço, ano, quilometragem, câmbio, combustível e carroceria continuam obrigatórios quando preenchidos. O motor exige pelo menos duas características compartilhadas além do tipo, incluindo ano, câmbio, combustível ou carroceria.

O cadastro registra as correspondências existentes. Alterações no estoque reavaliam o veículo na transação da alteração. A fila conserva uma linha por organização, destinatário e veículo e mantém os candidatos retidos. O painel exige `automotive.leads.read` para consulta e `automotive.leads.manage` para ações. O botão de contato manual exige interesse ativo, consentimento e telefone verificado. Abrir o WhatsApp não registra envio.

A migration Automotive 016 está aplicada no ambiente local. O contrato de transporte descreve modelos aprovados, identificadores, estados de entrega, eventos recebidos, retentativas e limites. A implementação do provedor, a verificação de telefone, a autenticação de webhooks e a fiscalização dos limites fazem parte do GOAL 14C.3. O simulador tem uso apenas no teste.

## Validação local

O Chromium autenticado em bancos `_test` registrou interesses pelo site e verificou consentimento, normalização, limite de envio, cancelamento privado e segregação por organização. O teste subiu uma foto sintética, publicou o veículo pela API administrativa, reduziu o preço e pausou uma busca no painel. Os indicadores e a lista de correspondências refletiram cada alteração. Buscas com telefone pendente não geraram itens na fila nem ofereceram o botão de contato manual.

A validação de persistência em PostgreSQL isolado verificou a fila retida para contatos sintéticos ativos e verificados, a deduplicação de buscas com o mesmo destinatário, a ausência de notificações retroativas e o cancelamento de candidatos por pausa ou reserva. O teste unitário cobre as regras do motor e o transporte simulado. As capturas de 375 e 1440 px estão em [docs/screenshots/radar](../screenshots/radar/). A cobertura do fluxo verificado usa fixtures, pois o provedor e a comprovação de posse do número entram no GOAL 14C.3.

## WhatsApp oficial

A partir da migration 017, novos cadastros podem confirmar o número por mensagem iniciada pelo visitante. Configuração, modelos de marketing, aprovação, estados de entrega, cotas e opt-out estão no [guia de WhatsApp](AUTOMOTIVE_RADAR_WHATSAPP.md). As capturas de validação ficam em [docs/screenshots/radar-whatsapp](../screenshots/radar-whatsapp/).

## Autogestão e redução de preço

O link individual confere acesso ao interesse correspondente. O token no fragmento é apresentado à operação de gestão. Consultar, editar com versão atual, pausar, retomar quando verificado ou cancelar. A edição recalcula correspondências. A preferência específica de redução depende do identificador público do anúncio e do histórico registrado. O telefone isolado não serve de autorização. Vínculos com a ficha comercial exigem confirmação humana e só exibem interesses ativos elegíveis. Continuam valendo consentimento, supressões e limites do canal. Nenhum envio real foi autorizado.
