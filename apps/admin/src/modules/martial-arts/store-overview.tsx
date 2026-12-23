import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Feedback, PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { storeLinks } from './navigation';
import { SchoolBack, SchoolTable } from './school-ui';

const inventory = z.object({
  outOfStock: z.number(), lowStock: z.number(),
  movements: z.array(z.object({
    id: z.uuid(), name: z.string(), sku: z.string(), createdAt: z.string(),
    kind: z.enum(['entry', 'adjustment', 'sale', 'reservation', 'release', 'return']),
    physicalDelta: z.number(), reservedDelta: z.number(),
  })),
});
const movementNames = {
  entry: 'Entrada', adjustment: 'Ajuste', sale: 'Venda',
  reservation: 'Reserva', release: 'Liberação', return: 'Devolução',
};
const orders = z.object({ pending: z.number(), availabilityInquiries: z.number(), ready: z.number(), expired: z.number() });

const cents = z.string().regex(/^\d+$/);
const sales = z.object({ todayCents: cents, monthCents: cents, receivedCents: cents, outstandingCents: cents });
function money(value: string) {
  const amount = BigInt(value);
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? '−' : ''}R$ ${(absolute / 100n).toLocaleString('pt-BR')},${(absolute % 100n).toString().padStart(2, '0')}`;
}

export function StoreOverview({ org, user }: { org: Organization; user: Identity }) {
  const links = storeLinks(org);
  const can = (permission: string) => org.permissions.includes('martial_arts.store.' + permission);
  const root = `/admin/martial-arts/${org.id}/store`;
  const stock = useQuery({
    queryKey: ['store-overview', user.id, org.id, 'inventory'],
    enabled: can('inventory.read'),
    queryFn: async ({ signal }) => inventory.parse(await (await adminRequest(root + '/inventory/summary', { signal })).json()),
  });
  const requests = useQuery({
    queryKey: ['store-overview', user.id, org.id, 'orders'],
    enabled: can('orders.read'),
    queryFn: async ({ signal }) => orders.parse(await (await adminRequest(root + '/orders/summary', { signal })).json()),
  });
  const totals = useQuery({
    queryKey: ['store-overview', user.id, org.id, 'sales'],
    enabled: can('sales.read'),
    queryFn: async ({ signal }) => sales.parse(await (await adminRequest(root + '/sales/summary', { signal })).json()),
  });
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const [from, setFrom] = useState(today.slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [category, setCategory] = useState('');
  const validPeriod = !!from && !!to && from <= to;
  const categories = useQuery({
    queryKey: ['store-overview', user.id, org.id, 'categories'],
    enabled: can('sales.read') && can('products.read'),
    queryFn: async ({ signal }) => z.array(z.object({ id: z.uuid(), name: z.string() }))
      .parse(await (await adminRequest(root + '/categories', { signal })).json()),
  });
  const ranking = useQuery({
    queryKey: ['store-overview', user.id, org.id, 'ranking', from, to, category],
    enabled: can('sales.read') && validPeriod,
    queryFn: async ({ signal }) => z.array(z.object({ id: z.uuid(), name: z.string(), quantity: cents }))
      .parse(await (await adminRequest(root + '/sales/best-sellers?' +
        new URLSearchParams({ from, to, ...(category ? { category } : {}) }), { signal })).json()),
  });
  const canReadMargin = can('sales.read') && can('reports.cost');
  const margin = useQuery({
    queryKey: ['store-overview', user.id, org.id, 'margin', from, to],
    enabled: canReadMargin && validPeriod,
    queryFn: async ({ signal }) => z.object({
      grossCents: cents, discountCents: cents, netCents: cents, itemsWithoutCost: cents,
      costCents: cents.nullable(), profitCents: z.string().regex(/^-?\d+$/).nullable(),
    }).parse(await (await adminRequest(root + '/sales/margin?' + new URLSearchParams({ from, to }), { signal })).json()),
  });
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Loja" description="Resumo operacional de vendas, estoque, pedidos e produtos." />
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    {links.length ? <nav className="stock-actions" aria-label="Seções da loja">
      {links.filter(l=>l.path.endsWith("/categories")||l.path.endsWith("/inventory")).map(link => <Link className="button" key={link.path} to={link.path}>{link.name}</Link>)}{(can('products.read')||can('products.manage'))&&<Link className="button primary" to="/martial-arts/store/products#novo-produto">Cadastrar produto</Link>}
    </nav> : <Feedback title="Acesso negado" error/>}
    <div className="stock-grid">
      {can('sales.read') && <section className="stock-card school-panel">
        <h2>Vendas</h2>
        {totals.isPending ? <p role="status">Carregando vendas…</p> : totals.isError ? <p role="alert">Totais indisponíveis.</p> :
          <ul>
            <li>Vendas líquidas hoje: {money(totals.data.todayCents)}</li>
            <li>Vendas líquidas neste mês: {money(totals.data.monthCents)}</li>
            <li>Recebido acumulado: {money(totals.data.receivedCents)}</li>
            <li>Saldo em aberto: {money(totals.data.outstandingCents)}</li>
          </ul>}
      </section>}
      {can('inventory.read') && <section className="stock-card school-panel">
        <h2>Estoque</h2>
        {stock.isPending ? <p role="status">Carregando estoque…</p> : stock.isError ? <p role="alert">Estoque indisponível.</p> :
          <ul><li>Itens esgotados: {stock.data.outOfStock}</li><li>Itens com estoque baixo: {stock.data.lowStock}</li></ul>}
      </section>}
      {can('orders.read') && <section className="stock-card school-panel">
        <h2>Pedidos</h2>
        {requests.isPending ? <p role="status">Carregando pedidos…</p> : requests.isError ? <p role="alert">Pedidos indisponíveis.</p> :
          <ul><li>Pedidos pendentes: {requests.data.pending}</li><li>Consultas de disponibilidade: {requests.data.availabilityInquiries}</li><li>Prontos para retirada: {requests.data.ready}</li><li>Reservas vencidas: {requests.data.expired}</li></ul>}
      </section>}
    </div>
    {can('inventory.read') && stock.data && <section className="stock-card school-panel">
      <h2>Movimentações recentes</h2>
      {stock.data.movements.length ? <SchoolTable label="Movimentações recentes" columns={['Data', 'Item', 'Tipo', 'Físico', 'Reservado']}>
        {stock.data.movements.map(row => <tr key={row.id}>
          <td>{new Date(row.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</td>
          <td>{row.name} · {row.sku}</td><td>{movementNames[row.kind]}</td>
          <td>{row.physicalDelta}</td><td>{row.reservedDelta}</td>
        </tr>)}
      </SchoolTable> : <p>Nenhuma movimentação registrada.</p>}
    </section>}
    {can('sales.read') && <section className="stock-card school-panel">
      <h2>Produtos mais vendidos</h2>
      <div className="stock-actions">
        <label>De <input type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
        <label>Até <input type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
        {categories.data && <label>Categoria <select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">Todas</option>
          {categories.data.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
      </div>
      {!validPeriod ? <p role="status">Selecione um período válido.</p> :
        ranking.isPending ? <p role="status">Carregando ranking…</p> :
        ranking.isError ? <p role="alert">Ranking indisponível.</p> :
        ranking.data.length ? <ol>{ranking.data.map(item => <li key={item.id}>{item.name} · {BigInt(item.quantity).toLocaleString('pt-BR')} un.</li>)}</ol> :
        <p>Nenhum produto vendido neste período.</p>}
    </section>}
    {canReadMargin && validPeriod && <section className="stock-card school-panel">
      <h2>Margem no período</h2>
      <p>Considera todas as categorias no período selecionado.</p>
      {margin.isPending ? <p role="status">Carregando margem…</p> :
        margin.isError ? <p role="alert">Relatório de margem indisponível.</p> : <dl>
          <dt>Vendas brutas</dt><dd>{money(margin.data.grossCents)}</dd>
          <dt>Descontos</dt><dd>{money(margin.data.discountCents)}</dd>
          <dt>Vendas líquidas</dt><dd>{money(margin.data.netCents)}</dd>
          <dt>Custo das mercadorias vendidas</dt><dd>{margin.data.costCents === null ? 'Indisponível' : money(margin.data.costCents)}</dd>
          <dt>Lucro bruto estimado</dt><dd>{margin.data.profitCents === null ? 'Indisponível' : money(margin.data.profitCents)}</dd>
          {margin.data.itemsWithoutCost !== '0' && <>
            <dt>Linhas de venda sem custo registrado</dt><dd>{margin.data.itemsWithoutCost}</dd>
          </>}
        </dl>}
    </section>}
  </section>;
}
