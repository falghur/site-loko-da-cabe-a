# Gestão de acessos do painel

A administração de contas usa a sessão revogável do painel compartilhado. Somente o administrador da plataforma, provisionado pela CLI, pode criar contas comuns, associar uma conta existente a uma empresa ou alterar o perfil e a situação desse acesso. Os perfis atribuíveis pertencem ao módulo selecionado. A tela não altera contas de administradores da plataforma.

A migration core 008 oferece uma função PostgreSQL de escrita com privilégios restritos. Ela valida a sessão e o escopo, grava a alteração e registra autor, destino, empresa e o estado anterior e novo do vínculo na mesma transação. O papel runtime continua sem escrita direta em usuários e vínculos. Alterações de vínculo aproveitam o mecanismo de revogação de sessões existente.

A identidade do autor permanece referenciada pelo UUID no histórico de ações do estoque. A API resolve o nome no core ao ler os eventos de um veículo autorizado. Quando o nome não pode ser resolvido, o painel mostra o identificador armazenado.

## Operação e reversão

Aplique a migration 008 primeiro no banco isolado. A implantação local instala a migration antes de reiniciar a API e o painel. Para desabilitar o recurso, retire as rotas de gestão na aplicação e mantenha o ledger e os eventos. A migration é aditiva e preserva as permissões existentes. Contas ou vínculos criados seguem o fluxo normal de desativação e não devem ser removidos para reverter a interface.
