# Portal do aluno — operação (GOAL 15B.1)

O portal usa a autenticação central de `platform_core`; os dados escolares continuam em `martial_arts`. O portal só atende à organização Martial Arts definida explicitamente em `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID`. Não escolha automaticamente uma organização nem reutilize uma configuração de Automotive.

## Preparar o ambiente local

1. Confirme que `core/012_student_portal_auth.sql` foi aplicada:

   ```bash
   dc --profile tools run --rm db-tools --filter @platform/database status core
   ```

2. Em `.env`, configure `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID` com o UUID da organização escolar autorizada. API e site público precisam apontar para a mesma organização.
3. Use um papel escolar aprovado que tenha `martial_arts.portal.manage`. A migration concede a permissão ao papel `martial_arts_owner` quando ele existe. Para outro papel, a concessão é explícita:

   ```bash
   dc --profile tools run --rm db-tools --filter @platform/database auth:provision role-permission martial_arts_owner martial_arts.portal.manage
   ```

4. Recrie API, Admin e site Martial Arts após alterar Compose ou `.env`:

   ```bash
   dc up -d --wait api admin martial-arts-web
   curl -fsS http://localhost:3000/health/ready
   ```

## Conceder acesso

No Admin, selecione a organização Martial Arts e abra **Portal do aluno**. A pessoa pode usar e-mail cadastrado ou usuário emitido pela escola; e-mail não é obrigatório. Confirme identidade e contato antes de gerar convite. O sistema não envia e-mail nem mensagem automaticamente.

- **Aluno:** escolha um ou vários alunos. Cada convite do lote é individual. Conta própria para menor exige autorização expressa da escola e não recebe escopo financeiro.
- **Responsável ou pagador:** escolha uma pessoa do cadastro de responsáveis. Para liberar dados escolares ou financeiros de um dependente, confirme o vínculo e as permissões no cadastro escolar. Relações familiares, por si só, não concedem acesso.
- **Conta independente:** um responsável pode ativar a própria conta sem liberar dados de alunos. Um convite posterior pode vincular dependentes confirmados.
- **Escopos:** dados pessoais básicos, informações acadêmicas e financeiro são independentes. Nesta versão o financeiro é somente uma autorização; não há painel nem notificações de pagamentos.

Copie cada link na tela de criação. O token só aparece no fragmento da URL, fica armazenado como digest e é válido por sete dias e um uso. Pode ser revogado ou substituído por outro. Links não são exibidos de novo após sair da tela.

## Acesso e recuperação

O aluno ou responsável entra em `/portal/login/` usando e-mail ou usuário. A ativação inicial define a senha. `/portal/` lista somente dependentes autorizados; `/portal/alunos/{id}/` mostra os escopos concedidos. `/portal/perfil/` permite alterar senha e encerrar as outras sessões.

Para recuperação assistida, localize a conta no painel, confirme a identidade e gere um link válido por uma hora. Entregue-o diretamente por um canal autorizado. O link é de uso único; ao concluir, as outras sessões do portal são revogadas. A tela de login não revela se um e-mail está cadastrado.

Contas podem ser suspensas e restauradas. A suspensão revoga imediatamente as sessões do portal. **Revogar vínculo** remove o acesso daquele dependente sem desativar os outros vínculos da conta. Emissões, confirmações, mudanças de estado, revogações e recuperações são auditadas.

## Segurança e limites

- Sessões administrativas e do portal são isoladas; cookies são HttpOnly e mudanças usam CSRF e validação de origem.
- A API revalida organização, escopo e vínculo escolar antes de exibir dados pessoais ou acadêmicos. A tentativa de abrir outro aluno é negada.
- Avaliações de saúde não são expostas. Não há cadastro público irrestrito, SMTP, login social, painel financeiro, matrícula automática ou associação automática de responsáveis.
- Migrations e testes usam as credenciais de cada banco. Use exclusivamente `platform_core_test` e `martial_arts_test` para testes; não crie pessoas fictícias no banco operacional.

Evidências e limitações estão em [PROJECT_STATUS.md](../PROJECT_STATUS.md#goal-15b1--portal-de-autenticação-de-alunos-e-responsáveis).
