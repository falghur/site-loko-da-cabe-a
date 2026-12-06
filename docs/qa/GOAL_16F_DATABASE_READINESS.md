# GOAL 16F — Integridade e prontidão de banco de dados

**Status: concluído tecnicamente em ambiente local.** Auditoria somente leitura dos bancos operacionais, migrations corretivas aditivas e ensaio em cluster PostgreSQL descartável isolado. Nenhum banco operacional foi resetado; registros DEMO/operacionais preexistentes foram preservados. Nenhuma alteração de produção ou credencial foi feita; mudanças de privilégio foram limitadas aos três papéis runtime autorizados.

## Bancos e ledgers

O runner `@platform/database status` verificou todos os arquivos e checksums contra os ledgers locais:

| Banco | Última migration aplicada | Resultado |
| --- | --- | --- |
| `platform_core` | 020 — privilégios do registry DEMO | Todas as 20 migrations aplicadas, sem divergência |
| `automotive` | 019 — privilégios do registry DEMO | Todas as 19 migrations aplicadas, sem divergência |
| `martial_arts` | 062 — privilégios do registry DEMO | Todas as 62 migrations aplicadas, sem divergência |

Migrations são ordenadas lexicalmente pelo número, executadas em transação com advisory lock e registradas por SHA-256. Status local não encontrou arquivo aplicado ausente, checksum divergente ou migration pendente. FKs e constraints `CHECK` estão todas validadas: Core 85, Automotive 230 e Martial Arts 584; constraints não validadas: zero em cada banco. Índices inválidos/não prontos: zero em cada banco.

## Integridade e isolamento

- Automotive local: 49 veículos, em uma organização; nenhuma duplicidade de `(organization_id, stock_code)`. Radar local está vazio (0 interesses, matches e outbox). Os 12 vídeos locais são `ready`; um job está `complete`, sem referência órfã.
- Martial Arts local: 91 alunos e 91 linhas de dados privados cifrados; 31 têm ciphertext de contato de emergência e 91 têm ciphertext de observações. Todos os alunos têm linha privada. Isso é compatível com os valores nulos originais de contato e com a evidência de paridade de backup do GOAL 16E.1; nenhum conteúdo foi lido ou impresso. Há 502 cobranças e 222 pagamentos, sem cobrança ativa com valor/desconto inválido ou pagamento não positivo. Os 51 sellables respeitam estoque físico/reservado e valores não negativos; 90 movimentos de estoque não têm delta zero. O job de vídeo local está `complete`, sem órfão.
- As chaves compostas por organização e FKs locais preservam o escopo relacional. Os FKs não atravessam bancos; o serviço recebe a organização da sessão/guard e as queries de domínio filtram por `organization_id`. Código de autenticação seleciona a organização por membership e valida acesso antes de rotear o módulo. A checagem de privilégios de conexão confirma que cada runtime conecta somente ao banco do próprio domínio.
- `demo-data check all` local passou: Automotive (45 veículos DEMO, 40 publicados, 40 leads, 20 agendamentos, 8 chegadas); Martial Arts (90 alunos DEMO, 25 responsáveis, 5.045 frequências DEMO, 500 cobranças DEMO, integridade financeira `OK`); Portal (8 contas e 8 convites ativados). Conteúdo associado foi reconciliado à registry DEMO. A contagem não classifica registros fora da registry como DEMO.
- Há duas organizações locais, uma por domínio (`Automotive Smoke`, `Martial Arts Smoke`). O inventário operacional pode conter conteúdo fora da registry e permanece preservado. Configuração operacional, dados de usuários/sessões e dados reais não foram classificados como removíveis.

## Privilégios e correção aditiva

Os papéis owner são NOLOGIN e sem atributos administrativos. Migrators têm login e ownership dos schemas de migração/domínio. Nenhum runtime é superuser, CREATEDB, CREATEROLE, BYPASSRLS ou membro de outro papel. CONNECT foi confirmado somente para seu próprio banco.

As migrations aditivas `core/020`, `automotive/019` e `martial-arts/062` executam `REVOKE ALL PRIVILEGES` somente para os papéis runtime nas duas tabelas de registry. Nenhum grant substituto foi adicionado. A inspeção de dependências encontrou apenas uso pelos scripts `packages/database/scripts/demo-data*.mjs`, que conectam como migrator; nenhum código da API/Admin lê o registry com runtime. O migrator continua owner das tabelas e o tooling DEMO seedou e validou registros usando esse papel.

O provisionador agora revoga privileges dessas duas tabelas se elas já existirem, tornando reprovisionamento seguro. O default ACL geral do migrator foi preservado porque concede DML às tabelas normais de aplicação. Migrations de registry revogam especificamente esse default após criação; não foi introduzido um REVOKE default amplo que quebraria futuras tabelas operacionais.

Teste isolado e leitura local confirmaram, para ambos registries nos três domínios: zero privileges efetivos de runtime (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`), zero ACL runtime explícito e zero ACL PUBLIC. O runtime não tem memberships herdáveis (`NOINHERIT`, sem memberships); o teste de `has_table_privilege` verifica o resultado efetivo. O migrator manteve ownership/SELECT. Cada default ACL ainda contém as quatro permissões necessárias às tabelas normais, mas as migrations limpam especificamente as tabelas do registry.

## Consistência ORM/schema

As migrations SQL são a fonte de schema. A contagem real por catálogo mostrou 21 tabelas Core, 42 Automotive e 102 Martial Arts. Os schemas Drizzle declaram 10 tabelas Core e 17 Automotive; Martial Arts declara zero tabelas, somente o namespace. Portanto 10/21, 17/42 e 0/102 têm definição Drizzle neste pacote. Não há paridade integral possível nem diff automatizado confiável para os módulos incompletos. Nenhum schema foi sincronizado. É necessário aprovar/fazer a cobertura antes de declarar consistência ORM completa; não foi expandida neste GOAL.

## Provisionamento isolado

Um cluster PostgreSQL temporário, em rede Docker interna, sem volume persistente, com credenciais sintéticas efêmeras, foi criado exclusivamente para este ensaio e removido ao final. O teste não alterou o cluster operacional `postgres-test`, cujo conjunto local de papéis/credenciais está incompleto para executar o provisionador padrão.

- Provisionamento limpo criou Core, Automotive e Martial Arts com owners/migrators/runtimes esperados; Automotive preservou o proprietário legado previsto.
- Migrations completas executaram para os três domínios, incluindo Martial Arts staged 058–062. Uma segunda chamada ao provisionador foi idempotente e segundas chamadas de migration verificaram os ledgers sem reaplicar SQL.
- 059 falhou fechada sem prova íntegra do backfill; backfill sem chave de avaliação falhou com mensagem genérica de chave indisponível. Com chave efêmera somente de teste e banco sem registros, o backfill terminou com contagens zero; a migration então concluiu.
- A execução do provisionador/migrations não chama nem importa o seed DEMO. O seed é comando separado, restrito à configuração local `development`/`test`; provisionamento não cria organizações comerciais nem dados DEMO. Após a instalação limpa, os três registries tinham zero linhas.
- Regressão de privilégio executou nos três runtimes: negou `SELECT` e 24 operações DML (INSERT/UPDATE/DELETE/TRUNCATE por tabela) nos registries; INSERT/UPDATE/DELETE normal em `login_limits`, `automotive_lead_limits` e `experimental_inquiry_limits` passou dentro de transações revertidas. Uma concessão `ALL` temporária no Core `_test` foi removida por nova execução do provisionador e todas as verificações passaram novamente.
- Em `_test`, o tooling DEMO (conectado como migrator) criou fixtures sintéticas e semeou duas vezes sem duplicação: Automotive 45 veículos/40 leads/20 visitas/8 chegadas; Martial Arts 90 alunos/25 responsáveis/500 cobranças/25 produtos; Portal 8 contas. `demo-data check all` passou com integridade financeira `OK`. `cleanup preview all` mostrou contagens agregadas e 120 arquivos; nenhum comando de cleanup foi executado. O cluster tmpfs foi removido.
- Bootstrap local completo não foi executado, pois aciona configurações e builds do ambiente local. Produção não foi provisionada. O cluster compartilhado `postgres-test` continua sem credenciais Core/Automotive utilizáveis (28P01) e sem banco Core de teste; os ensaios limpos foram feitos no cluster efêmero isolado em vez de modificar ou reparar credenciais existentes.

## DEMO e preview de cleanup

Uma execução seed está registrada em cada domínio. A registry contém 55 referências Core/Portal, 497 Automotive e 13.941 Martial Arts (14.493 no total); os registros referenciados são apenas candidatos pertencentes à seed versionada, não uma autorização geral para apagá-los.

Os previews locais anteriores foram somente leitura: Automotive listou contagens por tabela e 120 arquivos. O combinado local `all` falhou fechado por dependências sem ownership DEMO no Martial Arts (attendance 3, class_instructors 1, class_sessions 1, portal_notifications 18, progression_events — três referências — e student_private_data 90). Esses registros permanecem preservados. No banco isolado limpo, `cleanup preview all` listou o inventário integral da seed e 120 arquivos de mídia. **Nenhuma limpeza foi executada em nenhum alvo.** Smoke organizations, referências acadêmicas, configuração e quaisquer registros reais/operacionais permanecem fora da fronteira de limpeza.

O preview originalmente serializava chaves primárias das dependências no erro. Foi corrigido `demo-data-cleanup.mjs` para emitir apenas tabela, constraint, tabela pai e contagem agregada. Sintaxe MJS, preview Automotive, bloqueio local `all`, preview `_test`, seed idempotente e `check all` foram verificados sem expor IDs ou valores privados. A validação usou migrator para tooling DEMO; o runtime não teve acesso ao registry.

O seed Martial Arts continha campos plaintext `emergency_contact` e `observations` que já não existem após a migration 059. Esses valores sintéticos foram removidos da inserção de novos alunos DEMO; o seed segue idempotente e não grava dados privados plaintext. As linhas DEMO já existentes na operação local não foram modificadas.

## Backup, keyring e mídia

Reutilizada a evidência de snapshot/restauração do GOAL 16E.1; não foi repetido o restore integral. O dump `martial_arts.dump` e a cópia independente do keyring estão presentes em `backups/goal16e1-20261206/`, ignorada pelo Git; diretório em modo 0700 e arquivos em 0600. Nenhum segredo foi lido/impresso. Uma recuperação de dados cifrados exige restaurar o dump e a versão correspondente do keyring, mantida em cofre criptografado e separado. Perder a chave torna o ciphertext irrecuperável.

Para produção: (1) fixar e revisar versões/credenciais fora do repositório; (2) provisionar bancos/roles mínimos com grants revisados; (3) fazer backup verificado e arquivar keyring separadamente; (4) aplicar migrations sequencialmente com ledger/checksum e janela/rollback documentados; (5) confirmar chaves e comportamento fail-closed antes de tráfego; (6) não executar seed DEMO; (7) armazenar mídia em backend persistente com backup coordenado de objetos e metadata, verificando referências, jobs e filas de cleanup antes da restauração. Produção e restauração operacional não foram executadas.

## Resultado, validações e limitações

Executado: `database status` após migrations locais; `database check`; `demo-data check all` local e isolado; previews de cleanup sem executar cleanup; `@platform/database check`; `node --check` para scripts alterados; `git diff --check`; `docker compose config --quiet`; readiness HTTP 200 com Core/Automotive/Martial Arts `up`; catálogos agregados, constraints, índices, grants diretos/efetivos/defaults. Provisionamento limpo/idempotente e migrations completas/repetidas passaram em cluster temporário isolado.

Após as migrations locais, provisionamento foi executado novamente; os agregados por `seed_name/table_name` da registry Core, Automotive e Martial Arts coincidiram exatamente com os snapshots anteriores. `demo-data check all` local passou. Docker operacional permaneceu saudável (API e PostgreSQL healthy; workers e ClamAV em execução). Não restaram containers/redes `goal16f` temporários. Nenhum valor de aluno, segredo, mensagem externa, DEMO ou dado operacional local foi modificado.

Limitações: o cluster de teste compartilhado continua sem credenciais Core/Automotive válidas; a validação usou cluster limpo próprio, isolado e descartável. Cobertura Drizzle incompleta (Core 10/21, Automotive 17/42, Martial Arts 0/102) permanece dívida técnica conforme solicitado, com migrations SQL como fonte de verdade. Produção, política de retenção, recuperação de keyring e consistência de backup de mídia permanecem pendentes para operação de produção. GOAL 16F está tecnicamente concluído para os ambientes de teste/local.
