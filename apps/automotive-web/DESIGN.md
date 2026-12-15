# Guara Motors — Stitch Refined

Identidade aprovada para o site público da Guara Motors. A referência de composição é a Home Refinada de stitch_psor.zip. Em conflitos de tokens prevalece guara_motors_design_system/code.html.

## Cores do export

| Papel | Claro | Escuro |
| --- | --- | --- |
| Fundo | #FFFFFF | #141414 |
| Texto | #141414 | #F3F4F6 |
| Texto secundário | #303236 | #C2C6CC |
| Superfície de card | #F3F4F6 | #1E2024 |
| Borda suave | #E5E7EB | #303236 |
| Contorno | #6B7280 | #9CA0A6 |
| Destaque | #2454CF | #4D7CFE |
| Texto sobre destaque | #FFFFFF | #1D1D1D |
| Erro | #BA1A1A | #FFB4AB |

## Tipografia e composição

Plus Jakarta Sans. Valores em pixels na ordem tamanho/entrelinha. Destaque 44/52 em desktop e 28/34 em celular, peso 700. Títulos 32/40, 24/32 e 18/26. Corpo 17/28, 15/24 e 13/20. Rótulos 14/20 e 12/16 em peso 600.

Espaços internos de 4, 8, 16, 24 e 32 px. Separação de seções de 48 ou 72 px. Margem de página de 48 px no desktop. Raios de 6, 10, 12, 16 e 24 px e formato de cápsula.

## Movimento

Usar 150 ms para mudanças de estado conforme o export, 250 ms para controles, 400 ms para painéis, 500 ms para revelar grupos e 600 ms para o showroom. Priorizar opacidade e deslocamentos curtos. Manter conteúdo visível sem JavaScript. Com movimento reduzido, remover deslocamentos e rotação automática. A pausa manual persiste após perda de foco ou retorno à aba.

## Uso no site principal

As páginas públicas usam Stitch Refined diretamente nas rotas SSR do Astro. Os caminhos antigos de Stitch redirecionam para essas rotas apenas em desenvolvimento. A página Sobre usa os mesmos dados de marca e atendimento. O layout reconhece o caminho original para aplicar a classe `stitch`, a folha de estilo e os comportamentos locais. O tema lê a preferência `guara-public-theme` antes da pintura. O Tailwind 4 fornece tema e utilitários, sem Preflight. A fonte variável é distribuída localmente pelo Fontsource sob a licença OFL.

A largura acompanha a janela, com margens de 3,33% entre 16 e 48 px por lado. O catálogo ajusta o número de colunas ao espaço disponível. A partir de 960 px os filtros acompanham a rolagem à esquerda. Abaixo disso ficam em um painel recolhível acima dos resultados. Textos longos e campos mantêm limites de leitura. A navegação se recolhe em 1000 px. O showroom coloca a imagem acima do texto até 800 px. A grade da página inicial passa a três colunas em 960 px. No detalhe, a galeria e o resumo têm dimensões iguais acima de 760 px. O conteúdo técnico ocupa a linha inteira. Em telas menores, os blocos ficam em uma coluna.

Na home, “Busca rápida” fica ao lado de “Ver catálogo” e abre um diálogo com filtros e atalhos de carroceria. O rodapé usa botões de atendimento escuros com ícones azul-claro e bordas discretas. Sem estoque elegível, usa a apresentação institucional. A consulta mantém destaques publicados e veículos recentes, exclui vendidos e evita repetir o mesmo slug. A disponibilidade exibida acompanha o registro. A fotografia de ambientação do site só substitui fotos de veículos nas capturas isoladas de teste, identificadas na comparação. A aplicação conectada exibe as imagens da API sem alterar registros.

## Interações e acessibilidade

As miniaturas ficam centralizadas em relação à foto. Quando falta espaço, a faixa rola horizontalmente e acompanha a seleção. O carrossel prioriza os destaques elegíveis da primeira página da API (até 100) e pode completar a faixa até seis itens com até três veículos recentes.

O Astro entrega o conteúdo inicial. A ilha React usa Embla com Fade para o gesto e a troca de fotos. O parâmetro físico de duração 20 do Embla resultou em cerca de 600 ms de transição no Chromium local, medidos pela opacidade dos slides. Motion movimenta o texto em 6 px. O ciclo de seis segundos reinicia após a interação e fica suspenso durante foco, hover, gesto, aba oculta ou saída da área visível. A pausa explícita prevalece. Com movimento reduzido, o conteúdo permanece disponível para navegação manual.

A galeria mantém o diálogo nativo, teclado, miniaturas e gestos da implementação pública. Na ampliação a foto acompanha o arraste do mouse ou do toque. As setas ficam nas laterais e o botão de fechar no canto superior direito. Nos cards e no detalhe, a situação vem antes do preço e a linha se adapta ao espaço disponível. Os formulários conservam os controles e mensagens do servidor. A busca rápida e os formulários de interesse usam diálogos nativos que preservam os campos ao fechar e reabrir. O Radar, o contato e o agendamento permanecem na página. Os atalhos de interesse e de conversa preenchem uma mensagem editável conforme o veículo ou a chegada. O agendamento mantém data, dados, consentimento e envio na mesma tela para preservar a validação conjunta e a escolha dinâmica de horários. A confirmação cabe à equipe.

O ClientRouter do Astro troca o conteúdo das rotas públicas e mantém o tema. Cada página inicializa seus controles ao entrar e libera os eventos globais ao sair. As transições respeitam a preferência por movimento reduzido.

O estoque oferece grade e lista, com 12, 24 ou 48 veículos por página. A URL preserva a visualização, a quantidade e os filtros na paginação. O Radar agrupa dados pessoais e critérios de busca lado a lado a partir de 900 px. Sobre e Contato compartilham o bloco de endereço e horários. No Sobre, os canais ficam no rodapé. No Contato, os links compactos acompanham o formulário.
