# Validação da carteirinha de aluno

A validação confirma que um código pertence a um cadastro escolar ativo na organização configurada. Não comprova identidade, pagamento ou vigência de uma matrícula específica. O código não autoriza acesso ao portal.

## Contratos

- A rota autenticada `GET /portal/dependents/:studentId/card` continua exigindo acesso acadêmico. Acrescenta `cardCode` (texto com oito caracteres) e `verificationQr` (PNG em data URL).
- A consulta em `/carteirinha/` aceita digitação e QR Code. O QR aponta para a origem configurada em `MARTIAL_ARTS_APP_ORIGIN` com identificador aleatório no fragmento. A página retira o fragmento antes de submeter o formulário. Em desenvolvimento com localhost, a leitura em outro aparelho não alcança o computador. Para imprimir cartões de uso externo, configure antes a origem HTTPS definitiva.
- O site envia `POST /public/martial-arts/cards/verify` pela ponte interna, com corpo JSON `{ "code": "..." }`. A API limita a 20 consultas por endereço em 15 minutos, restringe a consulta à escola e não retorna identificadores internos. Responde `{ "valid": true, "maskedName": "Primeiro *****" }` para cadastro ativo ou `{ "valid": false }` para os demais códigos bem formados. Respostas sem cache. O primeiro nome também é exibido para menores em consultas com código válido.
- O PDF é montado localmente. A frente resume as modalidades ativas. O verso apresenta três registros por página e existe mesmo sem matrícula.

## Migração local e implantação

Usar o fluxo de migrations do README. Aplicar as migrations de Martial Arts antes de atualizar a API e o frontend juntos. A 064 atribui um token aleatório independente do ID interno. A 065 introduz o número manual por escola. A 066 substitui os números provisórios de seis dígitos por códigos aleatórios de oito caracteres com letras e números, mantendo o token do QR. A chave única por escola e o gatilho também protegem inserções futuras. O preenchimento inicial pode bloquear gravações na tabela durante a transação.

Os números antigos deixam de ser aceitos. Os QR Codes emitidos desde a 064 continuam funcionando com a mesma origem. Cartões impressos sem QR ou que precisem do código manual atualizado devem ser gerados de novo. Validar formato, unicidade, troca de situação e isolamento de organizações em bancos de teste antes da aplicação. Em caso de falha na transação, a migration não é registrada. Para rollback após aplicação, voltar API e site juntos à versão anterior à verificação, mantendo as colunas e os tokens para uma correção progressiva. Não reemitir códigos nem reverter o banco automaticamente.
