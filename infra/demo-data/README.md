# Credenciais locais de demonstração

O comando `pnpm --filter @platform/database demo-data seed` cria `credentials.local.json` somente no ambiente de desenvolvimento local. A senha de cada conta é gerada uma vez, não aparece nos logs e não é substituída em execuções seguintes.

O arquivo de credenciais tem permissão restrita e está excluído do Git. Para testes isolados, o comando usa `credentials.test.local.json`. Não envie esses arquivos a serviços externos nem os reutilize fora do ambiente local.
