# Fotos do estoque Automotive

A API grava as variantes no volume Docker `platform-media-data`, montado em `/var/lib/platform/media`. O PostgreSQL armazena metadados e a referência da capa. Cada chave é gerada pelo servidor e preservada no backup. O painel usa as permissões de leitura e atualização de veículos da organização ativa.

A API valida a raiz de mídia ao iniciar. O diretório deve existir, ter caminho absoluto e não passar por links simbólicos. O envio recebe uma foto por requisição, com até dois envios ativos por processo e timeout de recepção de 120 segundos. Aceita JPEG, PNG e WebP estáticos, até 12 MiB e 40 megapixels. Cada veículo comporta até 20 fotos. A API corrige a orientação EXIF, converte as cores para sRGB e remove metadados, inclusive GPS. Gera WebP sem ampliar a imagem: principal de até 1920 px (qualidade 85), média de até 960 px (82) e miniatura de até 320 px (78). O original é descartado. Para produzir uma imagem maior ou em outro formato, será necessário enviar o original novamente.

A primeira foto preenche a capa se ela estiver vazia. A publicação exige as três variantes da capa. Para remover uma capa publicada, selecione outra foto verificada ou oculte o veículo. A API pública verifica organização e visibilidade em cada requisição. As respostas usam `no-store`. Cópias já baixadas continuam fora do controle da API.

## Inspeção e recuperação

Use a mesma função `dc` e o mesmo projeto Compose descritos no README.

```sh
dc exec -T api pnpm --filter @platform/api media:report
```

O comando somente lê. Relata quantidade de fotografias, variantes, bytes, arquivos órfãos, referências ausentes, tamanhos inconsistentes e gravações interrompidas. Execute durante uma pausa nas alterações para obter uma visão consistente. Uma foto em processamento pode aparecer temporariamente como órfã.

A API grava os arquivos antes de confirmar os metadados. Se a transação falhar antes do commit, tenta remover os arquivos que gravou. Se a confirmação do commit se perder, conserva os arquivos para revisão. Cada operação bem-sucedida entra no histórico do veículo na mesma transação da revisão. Na remoção, a API confirma primeiro a exclusão no banco. Uma falha de exclusão no disco pode deixar um órfão.

Antes de qualquer limpeza, pare as gravações da API, faça um backup coordenado, gere outro relatório e obtenha autorização explícita para cada chave. Remova apenas a chave exata confirmada como órfã dentro do volume. Para referência ausente ou com tamanho inconsistente, recupere o arquivo com a mesma chave de um backup compatível. Se o arquivo for irrecuperável, revise a capa e trate a substituição pelo painel. Não apague referências para silenciar o relatório.

## Backup coordenado

Pause as gravações de mídia e de estoque durante toda a janela. Com os escritores parados, obtenha os dumps pelos procedimentos de backup do banco local e faça um arquivo do volume de mídia em destino externo ao repositório. Registre o projeto Compose, a hora e os hashes dos dumps e do arquivo de mídia no mesmo manifesto. Os caminhos dentro do arquivo de mídia são as próprias chaves de armazenamento. Preserve essas chaves.

Ensaie a restauração em um banco isolado e um volume novo selecionados explicitamente. Confira se ambos estão vazios antes de escrever e mantenha os serviços que usam os dados originais separados do ensaio. Restaure o banco e extraia as variantes na raiz do volume, com acesso para o usuário da API. Execute `media:report` nas conexões e volume restaurados. Confirme contagens, ausência de arquivos ausentes ou divergentes e a entrega HTTP de uma variante de uma foto de teste publicada. Mantenha dumps e arquivos de mídia fora do Git.

O ensaio isolado restaurou o dump de `automotive_test` em um banco novo com sufixo `_restore_test` e extraiu a mídia em uma pasta separada. Foram verificadas 69 variantes WebP geradas pela API, com SHA-256, chaves e tamanhos iguais aos da origem e referências presentes no banco restaurado. Um segundo ensaio usou um projeto Compose descartável com a topologia padrão de teste. Restaurou Automotive e o contexto de organização do Core em bancos novos, concedeu leitura aos papéis de runtime e montou os arquivos restaurados em modo somente leitura. A API retornou HTTP 200 no veículo publicado e na capa WebP. Os bytes servidos eram idênticos aos do arquivo restaurado. O armazenamento deste GOAL é local.

## Tamanho do painel

O build Vite mediu 503,50 kB no JavaScript inicial (159,38 kB gzip) e 5,48 kB no módulo carregado sob demanda da galeria (2,13 kB gzip). O aviso existente para o pacote inicial acima de 500 kB permanece.

## Evidência de aceitação

| Cenário | Ensaio |
| --- | --- |
| Formatos, limites, EXIF e GPS | Testes unitários do Sharp e uploads HTTP de JPEG, PNG e WebP. GIF com MIME adulterado, animação e excesso de bytes são rejeitados. |
| Gravação parcial | A suíte HTTP simula disco sem escrita e falha de INSERT após gravar os arquivos. A revisão e a galeria permanecem intactas. |
| Revisão e limite | Duas alterações simultâneas com a mesma revisão têm um vencedor. Dois uploads concorrentes na última vaga deixam exatamente 20 fotos e apenas três variantes novas. |
| Capa e visibilidade | Publicação sem capa ou com variante ausente falha. A troca com remoção da capa é atômica. A foto permanece pública após venda e deixa de ser servida quando o veículo é ocultado ou arquivado. |
| Isolamento | Sessão, CSRF, origem, permissão, vínculo revogado e IDs de outras organizações são exercitados na suíte HTTP. |
| Integridade | O relatório detecta arquivo órfão, variante ausente, foto incompleta e estágio interrompido. O ensaio recuperou 69 variantes com hashes preservados e serviu uma capa restaurada por HTTP. |
| Interface | Chromium validou a galeria administrativa em 375, 768, 1024 e 1440 px nos dois temas. Após o GOAL 06C, o site público tem capturas próprias com fixtures sintéticas em `../screenshots/goal06c/`; diferenças de imagem decorrem da substituição das fixtures demonstrativas pela mídia isolada de teste. |

[Capturas do painel](../screenshots/goal07a/) · [Referências do site público](../screenshots/goal04/)

## Mídia Martial Arts em implementação — GOAL 10

A galeria da escola usa o subdiretório `martial-arts/` do mesmo volume, separado das chaves Automotive, e metadados no banco `martial_arts`. O backup coordenado deve incluir também esse subdiretório e um dump correspondente de `martial_arts`; preserve os caminhos e chaves. O relatório `media:report` atual verifica apenas Automotive e pode listar esse subdiretório como entrada inesperada: não o trate como órfão. O comando `pnpm --filter @platform/api school-media:report` gera relatório somente de leitura para a galeria da escola.

No GOAL 11, uma organização, mídia e publicação sintéticas foram criadas em `martial_arts_test`; o dump foi restaurado em `martial_arts_goal11_restore_test`, banco novo `_restore_test`. As três variantes WebP foram extraídas para diretório separado e conferidas contra as referências restauradas por chave, tipo, tamanho e SHA-256. Os arquivos de ensaio foram removidos após a verificação. Isso valida a recuperação dos metadados e dos bytes, mas não substitui um exercício periódico com backups coordenados mantidos fora do repositório. A entrega HTTP da variante escolar publicada é coberta separadamente pelo E2E Chromium do GOAL 10.

Remover uma imagem do painel revoga a entrega pública e preserva os arquivos e metadados para reconciliação e retenção. A exclusão física exige procedimento autorizado e ainda não está automatizada. Imagens de alunos não são publicadas automaticamente; a equipe deve confirmar autorização de uso, especialmente para menores.

## Guara Motors · material comercial

A galeria usa as variantes do veículo e grupos opcionais por identificador. Guia e entregas aproveitam capas públicas verificadas e as entregas podem referenciar depoimento autorizado. Imagens de usados ficam exclusivamente no registro privado da solicitação. Limite de duas imagens, até 400 mil caracteres Base64 cada. A API decodifica JPEG, PNG ou WebP, rejeita múltiplas páginas e reprocessa em WebP de até 1024 px. Não há URL pública para essas fotos. A aquisição cria rascunho sem copiar essas imagens para a vitrine.
