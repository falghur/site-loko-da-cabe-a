import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolBack, SchoolStatus, SchoolTable } from './school-ui';

const stock = z.object({
  id: z.uuid(), sku: z.string(), name: z.string(), physical: z.number(), reserved: z.number(),
  available: z.number(), minimum: z.number(), revision: z.number(), status: z.enum(['out', 'low', 'available']),
});
const movement = z.object({
  id: z.uuid(), physicalDelta: z.number(), reservedDelta: z.number(), reason: z.string(), createdAt: z.string(),
});
const listing = <T,>(item: z.ZodType<T>) => z.object({ items: z.array(item), hasNext: z.boolean() });
const stockPage = listing(stock);
const movementPage = listing(movement);
const labels = { out: 'Esgotado', low: 'Estoque baixo', available: 'Disponível' };

export function StoreInventory({ org, user }: { org: Organization; user: Identity }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, select] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const client = useQueryClient();
  const key = ['store-inventory', user.id, org.id];
  const root = `/admin/martial-arts/${org.id}/store/inventory`;
  const items = useQuery({
    queryKey: [...key, search, page],
    queryFn: async ({ signal }) => stockPage.parse(await (await adminRequest(
      root + '?' + new URLSearchParams({ search, page: String(page) }), { signal },
    )).json()),
  });
  const history = useQuery({
    queryKey: [...key, selected, historyPage], enabled: !!selected,
    queryFn: async ({ signal }) => movementPage.parse(await (await adminRequest(
      `${root}/${selected}/movements?page=${historyPage}`, { signal },
    )).json()),
  });
  const adjustment = useMutation({
    mutationFn: ({ id, ...value }: { id: string; kind: string; quantity: number; reason: string; revision: number }) =>
      adminRequest(`${root}/${id}/adjustments`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf }, body: JSON.stringify(value) }),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const active = items.data?.items.find(row => row.id === selected);
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Estoque da loja" description="Acompanhe quantidades físicas, reservas, disponibilidade e histórico por SKU." />
    <SchoolBack to="/martial-arts/store">Voltar à loja</SchoolBack>
    <label className="field school-search">Buscar produto ou SKU<input value={search} maxLength={160} onChange={event => {
      setSearch(event.currentTarget.value); setPage(1);
    }}/></label>
    {items.isPending ? <p role="status">Carregando estoque…</p> : items.isError ? <p role="alert">Estoque indisponível.</p> :
      items.data.items.length ? <section className="school-panel"><SchoolTable label="Estoque" columns={['Item', 'Físico', 'Reservado', 'Disponível', 'Mínimo', 'Situação', 'Ações']}>
        {items.data.items.map(row => <tr key={row.id}>
          <td>{row.name} · {row.sku}</td><td>{row.physical}</td><td>{row.reserved}</td>
          <td>{row.available}</td><td>{row.minimum}</td><td><SchoolStatus tone={row.status === 'available' ? 'positive' : row.status === 'low' ? 'warning' : 'danger'}>{labels[row.status]}</SchoolStatus></td>
          <td><button onClick={() => { adjustment.reset(); select(row.id); setHistoryPage(1); }}>Abrir estoque</button></td>
        </tr>)}
      </SchoolTable></section> : <p className="school-empty-state">Nenhum item encontrado.</p>}
    <div className="stock-actions">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <button disabled={!items.data?.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>
    {selected && <section className="school-panel">
      <h2>Movimentações {active?.sku}</h2>
      <button onClick={() => select('')}>Fechar movimentações</button>
      {active && org.permissions.includes('martial_arts.store.inventory.manage') && <form
        className="stock-form" key={active.id + ':' + active.revision} onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          adjustment.mutate({ id: active.id, kind: String(data.get('kind')), quantity: Number(data.get('quantity')),
            reason: String(data.get('reason')), revision: active.revision });
        }}>
        <fieldset disabled={adjustment.isPending}>
          <legend>Registrar movimentação</legend>
          <label>Tipo<select name="kind"><option value="entry">Entrada</option><option value="adjustment">Ajuste</option></select></label>
          <label>Quantidade a adicionar ou retirar<input name="quantity" type="number" min="-1000000" max="1000000" step="1" required/></label>
          <label>Justificativa<input name="reason" maxLength={500} required/></label>
          <button>Registrar movimentação</button>
        </fieldset>
      </form>}
      {adjustment.isError && <p role="alert">{adjustment.error instanceof Error ? adjustment.error.message : 'Ajuste indisponível.'}</p>}
      {adjustment.isSuccess && <p role="status">Movimentação registrada.</p>}
      {history.isPending ? <p role="status">Carregando histórico…</p> : history.isError ? <p role="alert">Histórico indisponível.</p> :
        history.data.items.length ? <SchoolTable label="Movimentações" columns={['Data', 'Físico', 'Reservado', 'Motivo']}>
          {history.data.items.map(row => <tr key={row.id}><td>{new Date(row.createdAt).toLocaleString('pt-BR')}</td>
            <td>{row.physicalDelta}</td><td>{row.reservedDelta}</td><td>{row.reason}</td></tr>)}
        </SchoolTable> : <p>Nenhuma movimentação registrada.</p>}
      <div className="stock-actions">
        <button disabled={historyPage === 1} onClick={() => setHistoryPage(historyPage - 1)}>Movimentações anteriores</button>
        <button disabled={!history.data?.hasNext} onClick={() => setHistoryPage(historyPage + 1)}>Mais movimentações</button>
      </div>
    </section>}
  </section>;
}
