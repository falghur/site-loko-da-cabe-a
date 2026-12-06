# GOAL 17A.2

**Status:** concluído e aprovado visualmente pelo usuário.

As capturas autenticadas do Admin local estão em [screenshots](screenshots/). Cada tela tem as versões `light` e `dark` em 1440, 768 e 390 px.

- `school-dashboard-*.png` registra os indicadores e atalhos da escola.
- `school-routines-*.png` registra o editor da rotina com dados de opções do backend.
- `automotive-inventory-*.png` registra o estoque com dados sintéticos existentes.

O script `capture-admin.mjs` usa uma conta de smoke existente. O teste usa uma sessão real, sem criar contas ou salvar dados de negócio. A conta local usada para as capturas permite trocar entre as duas organizações, mas não tem acesso ao Radar. Nesse cenário, o teste verifica a ausência do link e a negativa de acesso direto.

`test-navigation.mjs` complementa o Chromium com dois testes puros da mesma lógica de produção. Eles cobrem os links comerciais com e sem permissão, as regras de leitura da escola e a separação dos módulos. O caso autorizado do Radar foi exercitado no agrupador.

A validação autorizada também passou. O modo `RADAR_NAVIGATION_ONLY=1` de `packages/database/scripts/test-vehicle-radar-browser.mjs` usa fixtures do PostgreSQL isolado. O Chromium selecionou Automotive, abriu Comercial e navegou para Radar de demanda. A seção de WhatsApp retornou HTTP 200 para gestor e leitor. O gestor salvou os controles desligados com HTTP 200. O leitor não viu o botão de salvar, e a API recusou a alteração direta com HTTP 403. O envio permaneceu desligado no servidor e na organização, com parada de emergência ativa. As fixtures foram removidas.
