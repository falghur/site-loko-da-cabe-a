# Artes marciais — propostas visuais

Estudo local para escolha da proprietária. Nenhuma direção está aprovada. Conteúdo, marca, modalidades e figuras são provisórios; as formas gráficas foram criadas em CSS, sem fotografias ou alegação de representar a escola. A avaliação de fotografia real dependerá de imagens autorizadas e informações sobre a escola.

## Referências e ferramentas

- [Tina Takahashi Martial Arts School, estudo visual](https://dribbble.com/shots/25213690-Website-Design-for-Martial-Arts-School): energia e escala tipográfica.
- [Kata, template de estúdio](https://hatchable.com/sites/kata): ritmo editorial e apresentação de escola.
- Astro, CSS e Chromium/Playwright local. Huashu Design, Frontend Design e MCP shadcn/ui não estavam disponíveis na sessão; nenhuma instalação global foi realizada.

## Direções

1. **Tradicional e filosófica** — verde profundo `#34463d`, papel `#ede8db`, Georgia e sans-serif para rótulos. Arco, seções centradas e lista de modalidades sugerem calma e disciplina. Forte para transmitir tradição; menos expressiva para uma escola que queira enfatizar intensidade.
2. **Força e movimento** — carvão `#141619`, lima `#d8f344`, Arial e Impact quando disponíveis. Blocos diagonais, letras grandes e faixas contrastantes priorizam energia. Forte presença esportiva; a cor intensa pode não corresponder ao tom desejado.
3. **Tradição contemporânea** — marfim `#f4f1ea`, terracota `#a74d37`, carvão `#252523`, Georgia e Arial. Composição editorial, círculo e cartões assimétricos combinam sobriedade e calor. Versátil, mas depende de boas fotografias para ganhar personalidade específica.

A direção 3 é a recomendação inicial por combinar acolhimento, clareza e linguagem contemporânea sem presumir modalidade. A decisão pertence à proprietária.

## Como comparar

Com a stack local em execução, abra `http://localhost:4322/design-preview/`; as propostas ficam em `/design-preview/direction-1/`, `/design-preview/direction-2/` e `/design-preview/direction-3/`. As rotas são acessíveis no servidor de desenvolvimento e são removidas da saída do build. Todas possuem `noindex`. Capturas em `docs/screenshots/goal08/direction-{1,2,3}-{375,768,1440}.png`; a barra flutuante visível nas capturas é a ferramenta de desenvolvimento do Astro.

## Decisões para aprovação

- Qual direção representa melhor a escola? Há elementos de outras que merecem ser combinados?
- Qual é o nome oficial, público principal e conjunto de modalidades realmente oferecidas?
- Quais valores, história, instrutores e informações de contato foram autorizados para publicação?
- Haverá fotografias próprias autorizadas de pessoas, treinos e ambiente? Qual tom visual elas devem ter?

## Decisão e implementação — GOAL 09

A proprietária aprovou a Direção 3. A homepage e as páginas institucionais usam sua paleta, Georgia/Arial, composição editorial e arte provisória. A navegação foi ampliada para as páginas reais e cartões demonstrativos foram substituídos por estados vazios; nenhum conteúdo de negócio foi presumido. Os estudos anteriores continuam disponíveis apenas no servidor de desenvolvimento. Conteúdo, instrutores, modalidades, horários, fotografias, canais de contato e disponibilidade de aula experimental precisam de confirmação.

## Aplicação no site público

A fundação pública usa marfim, carvão, terracota, títulos em Georgia e texto em Arial. Cabeçalho amplo, menu móvel nativo e rodapé oferecem acesso ao Portal do Aluno. A homepage usa o nome e o texto configurados. Fotografias publicadas aparecem com o contexto da galeria, da modalidade ou do perfil. A agenda agrupa os horários publicados por turma, com modalidade identificada e horário legível no celular. Campanhas de matrícula continuam acessíveis apenas pelo link controlado. O portal autenticado conserva sua apresentação.
