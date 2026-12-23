# Financeiro escolar · GOAL 20

## Recebimentos da Loja no painel integrado

Acesse **Financeiro → Relatórios**. Pagamentos vinculados a cobrança entram pelos registros de pagamentos. Para quem também possui `martial_arts.store.sales.read`, entram ainda as vendas com método registrado e sem cobrança, pela data da venda. A reversão da venda direta usa a data do estorno. Os totais de recebimentos válidos excluem estornos. O caixa separa entradas e estornos. Esse cálculo inclui o histórico registrado e não gera lançamentos retroativos. Reservas e retiradas não são entradas. Nenhuma forma de pagamento externo é processada pelo painel.

## Leitura dos indicadores

A visão executiva em Relatórios requer leitura de relatórios e pagamentos. O total de pessoas deduplica as matrículas ativas de hoje. A distribuição por modalidade pode incluir a mesma pessoa em duas modalidades. A distribuição por plano conta acordos. A mensalidade contratada soma uma vez cada acordo mensal vigente. Esses números atuais não simulam posições históricas.

O filtro de datas incide nos inícios, encerramentos e solicitações recebidas. Conversões exigem matrícula vinculada. As cobranças não canceladas são selecionadas pelo vencimento. O saldo usa os pagamentos válidos atuais. Vencido está incluído no pendente. As emissões mensais são líquidas de descontos. A visão de caixa usa a data do pagamento, da reversão e da despesa efetivamente paga. O resultado corresponde às entradas menos os estornos e despesas. Ele não representa lucro contábil. Receitas ou devoluções que não passaram pelo livro de pagamentos não são reconstruídas.

## Registro manual

1. Em Financeiro, filtre por aluno, pagador autorizado, situação ou referência. A modalidade usa o retrato registrado no acordo. Registros antigos sem esse vínculo não têm modalidade inferida.
2. Selecione as cobranças e revise os valores em reais. Um pagador familiar deve ter vínculo explícito de responsabilidade com todos os dependentes. Ajuste datas e métodos individuais quando necessário.
3. Confira o total e confirme uma vez. O servidor bloqueia as cobranças em ordem estável e confere organização, revisão, saldo e identificador do lote na transação. Os lançamentos individuais alimentam o caixa uma única vez. Para correções, use o estorno autorizado do pagamento correspondente.
4. Em Relatórios, registre a despesa paga com categoria, data e valor. Corrigir exige motivo e cria outra revisão. Só a última versão entra no resultado. Os cálculos usam centavos inteiros.

## Vigência

A substituição preserva o contrato anterior até a véspera da nova vigência. Para o próximo ciclo mensal, a interface propõe o primeiro dia do mês seguinte, conforme a competência mensal do gerador. O dia de vencimento continua configurável. Outra vigência futura continua disponível. Mudanças imediatas não geram nova mensalidade naquela competência. Um ajuste manual exige o fluxo financeiro autorizado. Não há rateio proporcional automático.

Na edição da matrícula, confira plano, motivo, vigência e previsão de retorno. Manter mensalidades, suspender novos períodos ou ajustar manualmente são decisões diferentes. A suspensão alcança o acordo selecionado inteiro, inclusive combinado. Ela considera o início da competência dentro do intervalo autorizado e deixa de valer no retorno efetivo ou previsto. Nenhum retorno acadêmico é automático. O encerramento de acordo combinado requer substituição que preserve as demais modalidades. Não alterar cobranças emitidas nem descontar dias do prazo de graduação.

A homologação de datas de corte, períodos parciais e acordos combinados reais permanece pendente. Não há integração bancária ou geração de pagamentos online.

### Conferência por competência e caixa

Expanda a distribuição em Relatórios. As linhas mensais mostram somente meses com lançamentos no intervalo, agrupados pelo vencimento para mensalidades, data de pagamento para entradas e despesas e data de reversão para estornos. As despesas usam a última revisão. A receita contratada atual conta cada acordo mensal uma vez. O histórico de caixa não permite reconstruir a quantidade de pessoas ativas em cada data.

A homologação usa duas matrículas para cada acordo sintético em banco isolado. Confira a alteração no ciclo seguinte, o ajuste manual e a troca imediata sem adicional. Em afastamentos, confira a chamada, o bloqueio de emissão se escolhido e a preservação das cobranças anteriores. Confirme o retorno manualmente.
