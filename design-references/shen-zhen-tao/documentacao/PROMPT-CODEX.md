# GOAL — Kung Fu Shen Zhen Tao: banner institucional e história

## Objetivo

Atualizar **somente a página pública da modalidade Kung Fu Shen Zhen Tao** do frontend de artes marciais (identifique a estrutura atual de `apps/martial-arts-web`). Aplicar o banner visual aprovado, no mesmo nível de acabamento da modalidade Krav Maga Bukan, e acrescentar uma história breve da escola. O ZIP foi extraído em `design-references/shen-zhen-tao/`. Leia seus arquivos de referência e documentação antes de alterar código.

## 1. Auditoria antes da implementação

- Localize as rotas, o conteúdo e o componente de modalidades existente, e como o banner da Bukan foi implementado. Reutilize Astro, componentes, tokens, tipografia, CSS e temas do projeto sempre que possível.
- Identifique a modalidade pelo ID/slug/configuração real, nunca por posição na lista. Não alterar as outras modalidades, o portal do aluno, o admin, o frontend Guara Motors ou o backend sem necessidade.
- Preserve os dados reais e o comportamento existente: horários, turmas, navegação, links, matrícula/aula experimental e formulários. A escola possui Kung Fu adulto, Kung Fu infantil e Krav Maga Bukan; não criar turmas, horários ou informações não cadastrados.

## 2. Banner institucional

Use `referencias/banner-shen-zhen-aprovado-simulacao.png` como referência principal. A composição aprovada tem fundo carvão, transição cinza contínua, retratos monocromáticos e degradê escuro inferior, bordas arredondadas, detalhes discretos em dourado e uma linha vermelha.

À esquerda: símbolo oficial da Shen Zhen Tao **somente se localizado em asset oficial do repositório ou fornecido pelo responsável**; texto “KUNG FU” e “SHEN ZHEN TAO”. Se não existir símbolo autorizado, mantenha a versão tipográfica sem emblema. Não usar o símbolo da Bukan nem inventar uma marca.

À direita, em ordem:
- **FUNDADOR — Robson Bélli**.
- **MESTRE — Davi Patto**.
- **INSTRUTOR — Arthur Patto**.

Os retratos aparecem integrados, sem as paredes/quadros das fotografias, sem cards, divisórias ou contornos. O uniforme preto tradicional de Robson mantém suas amarrações brancas. A simulação aprovada de Davi e Arthur usa uniforme preto com gola tradicional e fechos pretos discretos. Não alterar rostos, poses ou acrescentar emblemas fictícios.

**Procedência e publicação:** as fotos reais estão em `fotos-originais/`. O banner aprovado é um estudo visual tratado por IA, inclusive com roupas simuladas e possibilidade de pequenas alterações nos rostos. Use-o na prévia local para avaliação; não o apresente publicamente como fotografia autêntica. Para a versão definitiva, confirme autorização de uso e representação com os retratados/cliente, prefira arquivos oficiais ou recortes fiéis e, se necessário, substitua a arte sem mudar o layout. Não gerar novos rostos ou inventar uniformes adicionais. Se não houver aprovação para publicação, manter o atual banner público ou usar somente conteúdo comprovadamente autorizado.

Implemente o layout de modo responsivo: em desktop, composição horizontal semelhante à referência; no celular, identidade acima e três retratos identificáveis, podendo utilizar disposição empilhada se necessário. Não cortar faces ou nomes. Quando possível, usar os nomes, títulos e título principal como HTML acessível sobre imagens independentes, não duplicar textos se utilizar a imagem composta, e fornecer texto alternativo adequado. Não esticar o banner; evitar as margens brancas da referência por enquadramento. Utilize assets locais e otimize formatos/tamanhos sem alterar traços. Garanta contraste e integração com tema claro e escuro. Transições discretas, sem autoplay no banner institucional; respeitar `prefers-reduced-motion`.

## 3. História da Shen Zhen Tao

Abaixo do banner, crie uma seção compacta chamada “História da Shen Zhen Tao”, antes das informações operacionais de turmas/horários. Não transformar em uma página longa de biografias. Use o texto abaixo (ou uma versão editorial equivalente, sem alterar fatos):

> A Escola Shen Zhen, fundada pelo mestre Robson Bélli, já promovia o Kung Fu e a cultura oriental em Maringá, Paraná, em 2010. Sua trajetória inclui a organização de métodos de ensino e a formação de praticantes e professores.
>
> Ao longo dos anos, Davi Patto e Arthur Patto passaram a integrar essa história de transmissão das artes marciais. Em 2020, Davi era apresentado publicamente como representante da escola no Brasil e faixa preta 5º dan de Kung Fu Shen Zhen Tao. Em Guarapuava, Arthur atua no ensino das artes marciais na Escola Shen Zhen.
>
> A prática oferecida pela escola às turmas de Kung Fu adulto e infantil valoriza a disciplina, o respeito, a dedicação e a evolução técnica orientada pelos professores.

Opcionalmente, substituir parte do texto por uma linha do tempo pequena com quatro marcos: **2010 — Escola em Maringá**, **2012 — Organização do ensino (currículo Wing Chun atribuído a Robson)**, **2020 — Atuação de Davi Patto**, **Atualmente — Ensino em Guarapuava com Arthur Patto**. Evitar conteúdo repetido. Consultar `documentacao/FONTES-E-HISTORIA.md` para as fontes e limites. A fonte de 2012 é um documento divulgado por terceiros, não o currículo atual da escola; omitir o marco se não estiver suficientemente verificado.

Não confundir a história geral do Kung Fu chinês com a criação da Shen Zhen Tao. Não afirmar que o estilo foi criado em 2010; existe documentação da escola nesse ano, mas não uma data exata de criação. Não inventar significado do nome, linhagem, sucessão, graduações atuais, datas ou cargos. Não copiar o currículo de Wing Chun para a modalidade nem modificar graduações no sistema. O parentesco e a condição de fundador foram confirmados pelo solicitante; respeitar essa confirmação, sem inventar novos vínculos.

## 4. Validação e entrega

- Execute os checks do frontend disponíveis no repositório, build e smoke das rotas afetadas. Teste a página em desktop (1440 px), tablet (768 px), mobile (390 px), temas claro/escuro e movimento reduzido. Confira ausência de overflow horizontal, texto cortado, imagens quebradas, contraste insuficiente e erros no console.
- Verifique que o banner da Bukan, os horários, os formulários e as demais rotas continuam como antes. Evite envios reais de formulários.
- Apresente capturas desktop/mobile em ambos os temas, lista de arquivos alterados, fontes usadas, decisões e limitações. Se os retratos aprovados ainda não tiverem autorização para publicação, deixe a proposta apenas para revisão local.
- Não faça commit, push, merge, publicação ou deploy automaticamente.

**Resultado esperado:** uma página coerente com o site atual e com o padrão visual da Bukan, mantendo identidade própria e uma história curta, verificável e fácil de ler. 
