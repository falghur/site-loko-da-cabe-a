# GOAL 16D — Aceitação complementar do portal do aluno

**Ambiente:** Docker local, organização `Martial Arts Smoke`. **Status:** conclusão técnica; limitações de conteúdo local registradas abaixo. Aprovação visual continua com a usuária.

## Evidência nova na organização local

`packages/database/scripts/test-16d-portal-local.mjs` entrou no Admin local com a conta autorizada existente e criou apenas um aluno, convite e conta sintéticos. O fluxo real de ativação do portal terminou sem bypass de autenticação. A conta recebeu o aluno autorizado e escopo acadêmico (`GET /api/portal/dependents/:id/academic` **200**); a consulta financeira sem concessão foi negada (**403**). O mesmo Admin publicou um aviso destinado somente à fixture; ele apareceu na caixa do portal, foi marcado como lido (**201**) e `read_at` foi confirmado no PostgreSQL. O usuário encerrou a sessão pelo fluxo normal (**204**).

A limpeza por IDs exatos foi confirmada pelo próprio roteiro e por consultas locais: zero aluno, convite, acesso, conta, sessão aberta, aviso ou notificação com os identificadores/prefixos sintéticos. Nenhum registro DEMO ou operacional foi alterado. O teste verificou o limitador antes do login e não removeu contadores.

Comandos efetivamente executados:

```sh
docker run --rm --network meuprojeto_default --add-host admin.localhost:127.0.0.1 \
  --env-file .env --env-file .env.internal.migrator --env-file .env.smoke-automotive \
  -e PLATFORM_DB_CLUSTER=development \
  -v "$PWD/packages/database/scripts:/workspace/packages/database/scripts:ro" \
  -v "$PWD/infra/demo-data/credentials.local.json:/workspace/infra/demo-data/credentials.local.json:ro" \
  -v "$PWD/apps/admin/src:/workspace/apps/admin/src:ro" \
  -v "$PWD/apps/admin/vite.config.ts:/workspace/apps/admin/vite.config.ts:ro" \
  -v "$PWD/apps/martial-arts-web/src:/workspace/apps/martial-arts-web/src:ro" \
  --entrypoint node platform-auth-browser-test:node26.13.1 \
  /workspace/packages/database/scripts/test-16d-portal-local.mjs
```

Resultado: `PASS local Admin→Portal: invite 201, normal activation, scoped academic 200/finance 403, targeted announcement publication→portal inbox→read, normal logout 204.`

## Cobertura reutilizada

| Fluxo | Evidência aceita |
| --- | --- |
| Convite, ativação, recuperação, suspensão/revogação e escopos | GOAL 15B.1 — Chromium e integração em `platform_core_test`/`martial_arts_test`; este GOAL acrescenta convite/ativação no Admin e portal locais. |
| Responsável, dependentes múltiplos e troca; menor sem financeiro; conta somente financeira | GOAL 17F — Chromium na organização local, cinco contas e rotas/negações; capturas e manifests em [`screenshots/goal17f/`](../screenshots/goal17f/). |
| Matrícula, acordo, grade, frequência, extras/reposições e pedidos de mudança | GOAL 15B.2/15B.2.1B/15B.2.1C e GOAL 17E.1 — testes Chromium/integrados; submissões contratuais e substituições em PostgreSQL isolado. |
| Cobranças, desconto individual/familiar, parcial, reversão e histórico | GOAL 15B.3 e GOAL 17E.1 — testes financeiros, familiares e mutação local autorizada; histórico financeiro local consultado no GOAL 17F. |
| Biblioteca privada, publicação/alvo, elegibilidade por mensalidade e restauração | GOAL 15C.1–15C.3 e GOAL 17F; após Martial Arts 057, GOAL 16C executou lifecycle de vídeo `training_library` no `martial_arts_test`, incluindo substituição, retry, remoção, idempotência, referência compartilhada e corrida de worker. |
| Rotinas publicadas, sessões pessoais e conclusão sem progressão oficial | GOAL 15C.2 — teste de portal/rotinas em banco isolado; a implementação mantém conclusão autorrelatada separada de presença e graduação. GOAL 17F não encontrou rotina elegível local para detalhe visual. |
| Avaliações, histórico de graduação e conquistas | GOAL 15C.4/15D e GOAL 16C — snapshots, publicação/correção, autorização acadêmica, menor e restrição financeira. |
| Eventos e participação | GOAL 15E.1 e GOAL 16C.0 — inscrições, presença verificada, autorização e notificações; reversão manual validada em GOAL 16C. |
| Certificados e verificação pública | GOAL 15E.2 e GOAL 16C.0 — emissão/download autorizados, revogação, troca, privacidade pública sem identificação e PDFs/QR. |
| Avisos e notificações | GOAL 15B.4/16C e novo fluxo local acima: publicação Admin direcionada, inbox, leitura e persistência. Push externo não foi acionado. |
| Carteirinha e PWA | GOAL 15F/15G e GOAL 17F — escopos, negações, cache allowlist, páginas privadas `no-store`, offline genérico e troca/logout de conta. |

## Estado atual e limites

- `/portal/login/` respondeu **200** com `Cache-Control: private, no-store`; API privada anônima respondeu **401** com `no-store, private`. Health/readiness respondeu **200**, Core, Automotive e Martial Arts `up`; `db-tools status` confirmou ledger local até Martial Arts **057**.
- A biblioteca local permanece como estava: `student_access_enabled=false`, `tuition_enforcement_enabled=true`, política configurada, revisão 2. Não houve alteração temporária. O banco local contém **zero vídeos privados prontos**; portanto, uma leitura autenticada de vídeo privado e uma conclusão de rotina não puderam ser demonstradas com conteúdo atual sem habilitar a biblioteca para a organização inteira. A autorização/lifecycle foram validados nos testes isolados citados, e a API privada local anônima segue negada (`401`).
- `PORTAL_PUSH_ENABLED=false` e não existe habilitação organizacional de push. Sem push real, HTTPS, dispositivos físicos ou entregas externas. Sem operações de pagamento reais.
- Não houve correção de código neste GOAL. Não foram repetidos builds, screenshots ou matrizes já aprovados. `git diff --check` passou após os artefatos de validação e documentação.

Sem alterações em registros preexistentes, permissões ou migrations. GOAL 16D tecnicamente concluído com evidência reutilizada e limite de conteúdo local explícito; uso em produção e inspeção visual final permanecem fora desta aceitação.
