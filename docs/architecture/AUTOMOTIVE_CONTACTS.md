# Contato comercial e interessados Automotive

## Configuração e leitura pública

A tabela `platform.commercial_settings` contém uma única configuração por organização Automotive. Ela armazena nome comercial, WhatsApp obrigatório, telefone, e-mail, endereço, horário, perfil oficial do Instagram, modelo de mensagem e estado do formulário. A API administrativa aceita escrita apenas com `automotive.settings.manage`; leitura exige `automotive.settings.read` ou `automotive.settings.manage`. A migration não atribui essas permissões a nenhum papel ou usuário.

`GET /public/automotive/settings?organization=<uuid>` retorna somente os campos de apresentação. A organização pública é selecionada pelo ambiente server-side do site; parâmetros de navegador não selecionam outra organização. O DTO não inclui revisão, autor nem timestamp. Astro usa `no-store`, consulta em cada requisição e mostra contatos quando há configuração válida. Sem configuração, os canais ficam ocultos e a página mantém o estado institucional.

Os links `wa.me` são construídos localmente no servidor. Números são armazenados em E.164. O modelo aceita apenas `{vehicle}`, `{status}` e `{url}`. Disponíveis recebem mensagem de consulta; reservados orientam confirmar a situação sem garantir disponibilidade; vendidos direcionam a opções semelhantes. O WhatsApp genérico é usado fora de detalhes de veículos. Nenhum endpoint do WhatsApp é chamado automaticamente.

## Formulário e API

O formulário geral está em `/contato/`; quando habilitado, o formulário contextual aparece em veículos publicados e visíveis. O navegador envia para `/api/public/automotive/interests`, uma rota same-origin que injeta `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID` do ambiente, valida origem, tamanho e conteúdo, e encaminha à ponte privada da API. O identificador da organização não é aceito do corpo público. O backend verifica novamente a organização Automotive e `interest_enabled`; referência a veículo precisa ser slug publicado e não arquivado. Para vendidos, o texto informa a consulta de semelhantes.

Campos são limitados e normalizados: nome (120), telefone internacional, e-mail (254), mensagem (2.000). A confirmação de privacidade é exigida. Honeypot preenchido recebe resposta neutra sem gravação. Chave UUID por submissão evita repetição; telefone com HMAC por organização limita a cinco envios por janela horária. A aplicação não grava informações pessoais em URL nem escreve o conteúdo da submissão nos logs. O feedback do formulário informa envio, validação e indisponibilidade sem limpar os dados em caso de erro.

## Leads e acesso administrativo

`platform.automotive_leads` guarda contato, status, revisão e snapshot de identificação do veículo. O snapshot mantém a referência comercial mesmo se marca, modelo, descrição ou publicação forem alterados. FK composta associa veículo e lead à mesma organização. Eventos registram submissão, alteração de estado e observações, sem copiar telefone, e-mail ou mensagem. O runtime pode ler/criar/atualizar leads; não recebe permissão de exclusão. Uma revisão impede sobrescrever alterações concorrentes.

O painel lista com paginação, busca por nome/contato, status e veículo; a ficha mostra a mensagem e permite observações internas, status e contato manual via link WhatsApp. Só usuários com permissões de organização correspondentes acessam esses dados. Consultas incluem a organização na chave de cache e são invalidadas ao mudar o contexto.

Permissões adicionadas: `automotive.settings.read`, `automotive.settings.manage`, `automotive.leads.read`, `automotive.leads.manage`. Para conceder acesso, use o comando interativo e explícito `auth:provision role-permission PAPEL PERMISSÃO` somente após aprovação do responsável. A operação acrescenta uma permissão Automotive de contatos ao papel indicado; não altera memberships nem atribui privilégios automaticamente a contas.

## Privacidade, retenção e exclusão

Leads ficam no banco lógico Automotive PostgreSQL, sob os papéis de execução e migration descritos em [operações de banco](DATABASE_OPERATIONS.md). Usuários administrativos com `automotive.leads.read` consultam contato e mensagem; `automotive.leads.manage` altera status e observações. O visitante recebe aviso curto ao lado do formulário e link para `/privacidade/`. Não há assinatura de marketing, envio automático, integração externa ou serviço de CAPTCHA.

Status `archived` é apenas organização operacional: **não apaga dados pessoais**. Não existe política automática de expurgo nem prazo aprovado no produto; antes da abertura pública, a empresa precisa definir responsável, finalidade, prazo por estado, canal de exercício de direitos e texto legal revisado. Tratar a retenção como pendência operacional, não como conformidade legal presumida.

O runtime não tem `DELETE`. Para atender exclusão autorizada, um operador com acesso de migration deve confirmar a organização e o UUID do lead, registrar autorização fora do banco e executar uma transação no banco Automotive local aprovado. Remover o histórico dependente e o lead remove também os registros de auditoria daquele lead:

```sql
BEGIN;
DELETE FROM platform.automotive_lead_events
 WHERE organization_id = '<UUID_ORGANIZACAO>' AND lead_id = '<UUID_LEAD>';
DELETE FROM platform.automotive_leads
 WHERE organization_id = '<UUID_ORGANIZACAO>' AND id = '<UUID_LEAD>';
COMMIT;
```

Confirme `row_count` antes do commit em execução interativa; use rollback se a organização/lead não corresponderem exatamente ao pedido. Nunca use valores reais em scripts, logs, documentação ou banco de teste compartilhado. O registro de rate limit contém HMAC do telefone e janela expirada é removida no envio seguinte; não é um cadastro de contato.

## Operação e validação local

1. Inicie a stack existente com `bash infra/scripts/bootstrap-local.sh` e valide as migrations no cluster isolado `_test`.
2. Aplique `core/004_automotive_contacts_permissions.sql` e `automotive/006_commercial_contacts.sql` por `db-tools` conforme o README.
3. Atribua somente permissões aprovadas com o CLI explícito; não altere o modo legado de autenticação.
4. Em `admin.localhost`, selecione a organização, configure dados sintéticos e habilite o formulário apenas para o ensaio.
5. Submeta contato descartável em um veículo publicado, confira a listagem e altere status/observações.
6. Desabilite ou remova a configuração de teste após validar. Leads de teste devem ser excluídos apenas no banco de teste isolado.

Integração PostgreSQL focada de configurações, projeção pública, submissão, duplicidade concorrente, honeypot, rate limit, isolamento, auditoria e revisão concorrente:

```bash
docker compose --profile test run --rm -T \
  -v "$PWD/apps/api/src:/workspace/apps/api/src:ro" \
  -v "$PWD/apps/api/scripts/integration-automotive-contacts.mjs:/workspace/apps/api/scripts/integration-automotive-contacts.mjs:ro" \
  db-test exec sh -c 'cd /workspace/apps/api && NODE_ENV=test PLATFORM_DB_CLUSTER=test AUTH_SECRET=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA node --import tsx scripts/integration-automotive-contacts.mjs'
```

O segredo constante acima é apenas uma chave descartável do ensaio, passada ao processo e nunca usada fora do cluster `postgres-test`. O script recusa execução quando `NODE_ENV` ou `PLATFORM_DB_CLUSTER` não identificam o ambiente de teste.

O formulário e as configurações não exigem rebuild. Uma mudança aparece na próxima requisição pública; nenhum cache de aplicação guarda dados de lead ou mantém configuração antiga.
