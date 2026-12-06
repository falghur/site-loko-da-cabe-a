# Configuração do WhatsApp oficial do Radar

## Conta e número

No portfólio empresarial da Guara Motors, identifique o aplicativo Meta, a conta WhatsApp Business (WABA) e o ID do número remetente. Conclua as verificações que o painel Meta exigir. Atribua os ativos de WhatsApp ao usuário de sistema e configure um token adequado ao envio de mensagens. Reserve acesso ao WhatsApp Manager para a gestão e aprovação de modelos.

Se o telefone já opera no WhatsApp Business App, confira a elegibilidade para usar o aplicativo e a API no mesmo número pelo fluxo oficial de coexistência. Confirme a opção no onboarding da conta e do número reais antes de alterar o registro. Se a opção não estiver disponível, planeje um número separado ou uma migração aprovada pela empresa. Consulte a seção sobre soluções para usuários do WhatsApp Business App na [documentação da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/).

## Ambiente e webhook

Configure somente na API as variáveis `RADAR_META_*` e `RADAR_PUBLIC_ORIGIN` descritas em `.env.example`. Use os IDs do mesmo aplicativo, conta e número. Vincule `RADAR_META_ORGANIZATION_ID` à organização Automotive do site. Informe uma origem pública HTTPS em `RADAR_PUBLIC_ORIGIN`, sem caminho. Guarde token de acesso, segredo do aplicativo e token de verificação no mecanismo de segredos do ambiente.

No painel Meta, registre o callback HTTPS `/webhooks/automotive/radar/whatsapp` e a assinatura do campo `messages` da WABA. O proxy deve preservar os bytes do corpo e o cabeçalho `X-Hub-Signature-256`. Exclua corpo, cabeçalhos sensíveis e parâmetros de consulta da rota dos logs. A API valida assinatura, WABA e Phone Number ID. Consulte o [guia oficial de webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/).

## Modelos para submeter

No WhatsApp Manager, crie os dois modelos como **Marketing**, idioma `pt_BR`, com quatro parâmetros de corpo posicionais e um botão de resposta rápida no índice 0 com o título **Parar avisos**. Preencha os exemplos solicitados com dados fictícios. Configure os nomes e idiomas no servidor após a Meta confirmar aprovação e disponibilidade na WABA. Os textos abaixo são propostas para aprovação.

**radar_exato**

> Guara Motors · Radar de Veículos. Encontramos um veículo que atende à sua busca: {{1}}, ano-modelo {{2}}, por {{3}}. Confira o anúncio: {{4}}. Para parar os avisos, responda SAIR ou use o botão Parar avisos.

**radar_similar**

> Guara Motors · Radar de Veículos. Encontramos uma alternativa semelhante à sua busca: {{1}}, ano-modelo {{2}}, por {{3}}. Confira o anúncio: {{4}}. Para parar os avisos, responda SAIR ou use o botão Parar avisos.

O corpo recebe, em ordem, marca/modelo/versão, ano-modelo, preço atual em BRL e URL pública. A carga do botão usa `RADAR_STOP`. Consulte a [referência de modelos WhatsApp da Meta](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/).

## Liberação e custos

1. Mantenha `RADAR_META_LIVE_DELIVERY=false` durante configuração e testes. A confirmação é iniciada pelo próprio visitante e expira em 30 minutos.
2. Configure faturamento na WABA e consulte a tarifa vigente de Marketing no WhatsApp Manager. Cadastre custo estimado por mensagem e orçamento mensal em BRL no Radar. O painel contabiliza reservas locais, inclusive resultados ambíguos, em horário de São Paulo. Concilie a estimativa com a fatura do provedor.
3. Comece com aprovação manual, limites baixos, intervalo por destinatário e alertas de correspondência exata. Após as verificações com a conta autorizada, o envio depende de permissão no servidor, entrega habilitada no painel e parada de emergência desativada.
4. Use a parada de emergência para suspender novos despachos. Para resultados ambíguos, confira os eventos e o identificador no provedor antes de decidir qualquer ação. Interesse verificado agora só pode gerar novos candidatos por eventos futuros de estoque.

A validação local deste GOAL usa conta e mensagens sintéticas. Aprovação dos modelos, elegibilidade para coexistência, faturamento e recebimento público pela Meta dependem de configuração posterior.
