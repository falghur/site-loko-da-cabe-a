# Dados locais de demonstração

O seed cria dados fictícios e identificáveis nas bases locais `platform_core`, `automotive` e `martial_arts`, para as organizações já configuradas no `.env`. Não cria organizações, não altera configurações comerciais existentes, não envia mensagens e não publica depoimentos fictícios.

Os registros usam identificadores determinísticos e ficam associados ao seed `local-demo-v1`. Repetir o comando atualiza somente o conjunto que ele próprio registrou; um conflito com dados não demo interrompe a operação. A limpeza verifica dependências e só remove linhas registradas pelo seed.

## Preparar e revisar

Use os aliases e a stack local definidos no [README](../README.md). Aplique as migrations locais pendentes, inclusive as migrations aditivas do registro demo:

```bash
dc --profile tools run --rm db-tools --filter @platform/database migrate
dc --profile tools run --rm db-tools --filter @platform/database demo-data preview all
```

O preview consulta apenas os registros já registrados como demo e mostra as organizações-alvo e os volumes previstos. Automotive e Martial Arts são semeados separadamente quando solicitado. Para preparar e validar o fluxo em PostgreSQL descartável, use o procedimento de integração isolada do README; as fixtures do seed devem ser criadas antes do `self-test`.

## Aplicar no ambiente local

O seed exige confirmação explícita. A primeira execução gera oito senhas aleatórias de desenvolvimento e grava as credenciais em `infra/demo-data/credentials.local.json`; execuções seguintes preservam essas senhas. O arquivo é ignorado pelo Git e não é exibido nos logs.

```bash
dc --profile tools run --rm db-tools --filter @platform/database demo-data seed all --confirm=seed-local-demo-data
dc --profile tools run --rm db-tools --filter @platform/database demo-data check all
```

Também é possível executar somente um domínio:

```bash
dc --profile tools run --rm db-tools --filter @platform/database demo-data seed automotive --confirm=seed-local-demo-data
dc --profile tools run --rm db-tools --filter @platform/database demo-data seed martial-arts --confirm=seed-local-demo-data
```

O escopo Automotive é a organização indicada por `AUTOMOTIVE_PUBLIC_ORGANIZATION_ID`; Martial Arts usa `MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID`. O core contém o usuário técnico inativo do seed e as oito identidades de acesso ao portal Martial Arts. O script confere que a configuração aponta ao cluster local e valida o nome esperado dos três bancos. Ele recusa `NODE_ENV=production` e alvos `_test` para a execução local normal.

## Conteúdo e cenários

- **Automotive:** 45 veículos (25 carros, 15 motos e 5 de outras categorias), dos quais 40 publicados (25 disponíveis, 5 reservados, 10 vendidos) e 5 rascunhos; 120 variantes de imagens WebP geradas localmente; 40 leads, 20 visitas, 8 chegadas futuras e 10 depoimentos fictícios que permanecem não publicados e sem autorização.
- **Martial Arts:** 60 adultos, 30 menores, 25 responsáveis, 15 grupos familiares, 3 professores, 8 turmas, chamadas em seis meses, cobranças e pagamentos em seis meses, 25 produtos com variantes e estoque, 40 pedidos (20 vendas e 20 reservas), 20 solicitações de matrícula e 8 exames. São usadas as modalidades existentes Shen Zhen Tao e Krav Maga Bukan. Graduações de demonstração são identificadas como não oficiais quando não há definição oficial configurada; planos e preços comerciais existentes não são substituídos.
- **Portal Martial Arts:** oito contas para testar aluno adimplente, aluno inadimplente, aluno em duas modalidades, menor com acesso restrito, responsável sem matrícula, responsável por vários dependentes, aluno que também é responsável e responsável com acesso somente financeiro.

Abra o painel em `http://admin.localhost:5173` e selecione a empresa desejada. Os veículos publicados aparecem no site Automotive em `http://automotive.localhost:4321/veiculos/`. A vitrine Martial Arts permanece sujeita às configurações já existentes da escola e da loja.

Para as contas do portal, consulte os e-mails e as senhas no arquivo local `infra/demo-data/credentials.local.json`; nunca copie esse conteúdo para logs, tickets ou documentação. Entre em `http://localhost:4322/portal/login/`. Os contatos são fictícios e usam domínios reservados `.example`; dados de teste não devem ser usados para contactar pessoas reais.

## Testar, verificar e limpar

Depois de preparar o cluster descartável `_test` conforme o README, crie as organizações e pré-requisitos sintéticos e execute o roteiro completo:

```bash
dc --profile test run --rm db-test --filter @platform/database demo-data:test:fixtures
dc --profile test run --rm db-test --filter @platform/database demo-data:test
```

O `self-test` semeia duas vezes, verifica contagens, vínculos oficiais, portal e integridade financeira, confirma que uma dependência não demo bloqueia a limpeza, depois limpa os registros isolados e verifica o registro vazio.

Antes de apagar dados locais, confira o plano. Se ele apontar dependências que não pertencem ao seed, corrija a referência por meio do fluxo normal da aplicação e repita o preview; não remova a dependência manualmente para forçar a limpeza.

```bash
dc --profile tools run --rm db-tools --filter @platform/database demo-data cleanup preview all
dc --profile tools run --rm db-tools --filter @platform/database demo-data cleanup all --confirm=delete-local-demo-data
```

A limpeza em um domínio pode preservar o usuário técnico do seed se o outro domínio ainda tiver dados registrados. Sessões do portal vinculadas às contas demo registradas são incluídas no plano e removidas com essas contas; sessões fora desse escopo continuam bloqueando a limpeza. Limpar Martial Arts também remove do arquivo local as oito credenciais do portal; Automotive não afeta essas credenciais. A rotina não reseta bancos nem apaga volumes.
