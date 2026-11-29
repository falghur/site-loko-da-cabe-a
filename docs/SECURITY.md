# Segurança administrativa

Registro do GOAL 03 legado. Desde o GOAL 01 do monorepo, os caminhos da aplicação são relativos a `apps/automotive-web/`. Consulte o [README](../README.md) para executar o ambiente atual e o [status](PROJECT_STATUS.md) para a validação recente.

## Limites desta etapa

O painel inicial só autentica contas administrativas e mostra um espaço reservado para estoque. Não existe cadastro público, recuperação de senha, gestão de veículos, upload, pagamento, API pública ou banco de dados de catálogo. A proteção depende de `APP_SECRET`, conexão PostgreSQL e implantação com HTTPS devidamente configurados.

## Contas e senhas

- Crie contas apenas por `npm run admin:create`, em terminal interativo com senha sem eco. Não passe senhas por argumento CLI, variável de ambiente, arquivo, formulário de cadastro ou log.
- Senha mínima do provisionamento: 14 bytes; máximo: 1.024 bytes.
- Hashes usam Argon2id PHC com 19.456 KiB, 2 passagens e paralelismo 1. A política cumpre a configuração mínima publicada pelo [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html); valide custo e desempenho antes de escalar o serviço.
- E-mail é trim/lowercase na aplicação e validado por constraint e índice único no PostgreSQL.
- Login inválido, e-mail inexistente e conta desativada têm a mesma resposta. A rota executa uma verificação Argon2id dummy para não revelar a existência de conta pelo caminho rápido.

## Sessões e cookies

- O servidor gera token de 256 bits por `crypto.randomBytes`; apenas SHA-256 do token é armazenado em `admin_sessions`.
- Sessão expira em 8 horas, é validada contra o banco a cada requisição administrativa e pode ser revogada no logout. Conta desativada, sessão inválida, expirada ou revogada não recebe acesso.
- CSRF da sessão é HMAC de `APP_SECRET` limitado ao ID e token da sessão; somente seu hash fica no banco. Login usa token nonce assinado no cookie HttpOnly, validade de 15 minutos e campo oculto do formulário.
- Em HTTPS, o cookie de sessão usa prefixo `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax` e `Path=/`. O cookie de desafio do login usa `SameSite=Strict`. Em desenvolvimento HTTP local, Secure é omitido; produção sem HTTPS é recusada.
- Toda operação mutável em `/admin/*` e `/api/admin/*` exige origem exatamente igual a `APP_ORIGIN` e CSRF válido. Login também valida origem e o desafio pré-autenticação.
- Dados de autenticação não usam `localStorage` nem são enviados ao cliente além do token CSRF necessário ao formulário.

## Tentativas e banco

- Um limitador PostgreSQL persistente permite até 9 tentativas por janela e bloqueia a décima chamada por 15 minutos, por e-mail e por endereço remoto. Fingerprints são HMAC; e-mail/endereço não ficam nas linhas do limitador.
- `clientAddress` representa a conexão observada pelo servidor. Não confie cegamente em `X-Forwarded-For`; em produção atrás de proxy, configure a rede para preservar uma origem de cliente confiável antes de depender de limites por IP.
- Consultas usam parâmetros de `pg`; tabelas e identificadores SQL são fixos no código/migrations.
- Pool limita conexões e tempo de query. `DATABASE_SSL=require` em produção verifica o certificado TLS; mantenha cadeia de confiança e credenciais do banco fora do repositório.
- `APP_SECRET` precisa ser um segredo aleatório de ao menos 32 bytes codificado em base64url. Trocar esse segredo invalida desafios, CSRFs e sessões derivadas; planeje rotação como revogação geral.
- Migrations registram checksum e usam lock PostgreSQL. Não edite migration já aplicada; crie novo arquivo versionado.
- Testes de integração limpam dados e só aceitam `TEST_DATABASE_URL` com banco cujo nome termina em `_test`, diferente de `DATABASE_URL`. Ainda assim, confirme a instância indicada antes de executar.

## Pendências operacionais

PostgreSQL e Docker não estavam disponíveis nesta estação. Não foram executadas migrations reais, provisionamento de administrador, login integrado, teste de sessão persistente, bloqueio por rate limit em banco ou revogação ponta a ponta. Antes de produção: provisionar PostgreSQL suportado com backups, TLS, menor privilégio e monitoramento; configurar segredos via gerenciador de ambiente; executar a suíte de integração num banco isolado; revisar a estratégia de proxy e os parâmetros de Argon2id com a infraestrutura final.
