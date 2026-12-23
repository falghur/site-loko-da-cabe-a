import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolStatus, SchoolTable } from './school-ui';

const order = z.object({ id: z.uuid(), availabilityInquiry: z.boolean(), customerName: z.string(), phone: z.string(), status: z.string(), revision: z.number(), reservationExpiresAt: z.string().nullable() });
const listing = z.object({ items: z.array(order), hasNext: z.boolean() });
const detail = order.extend({
  linkedSale:z.boolean(), pickupSupported:z.boolean(),
  email: z.string().nullable(), message: z.string().nullable(), notes: z.string(),
  items: z.array(z.object({ id: z.uuid(), name: z.string(), quantity: z.number().int().positive(), unitCents: z.string().regex(/^\d+$/), attributes: z.record(z.string(), z.string()) })),
});
const statuses = { new: 'Novo', in_progress: 'Em atendimento', confirmed: 'Confirmado', awaiting_payment: 'Aguardando pagamento', ready: 'Pronto para retirada', completed: 'Concluído', cancelled: 'Cancelado' };
const methods = { pix: 'PIX', cash: 'Dinheiro', debit_card: 'Débito', credit_card: 'Crédito', bank_transfer: 'Transferência', other: 'Outro' };

export function StoreOrders({ org, user }: { org: Organization; user: Identity }) {
  const [selected, select] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const cache = useQueryClient();
  const key = ['store-orders', user.id, org.id];
  const root = `/admin/martial-arts/${org.id}/store/orders`;
  const can = (permission: string) => org.permissions.includes('martial_arts.store.' + permission);
  const orders = useQuery({
    queryKey: [...key, page, search, status],
    queryFn: async ({ signal }) => listing.parse(await (await adminRequest(
      root + '?' + new URLSearchParams({ page: String(page), search, ...(status ? { status } : {}) }), { signal },
    )).json()),
  });
  const current = useQuery({
    queryKey: [...key, 'detail', selected], enabled: !!selected,
    queryFn: async ({ signal }) => detail.parse(await (await adminRequest(root + '/' + selected, { signal })).json()),
  });
  const change = useMutation({
    mutationFn: ({ id, path, method, body }: { id: string; path: string; method: string; body: object }) =>
      adminRequest(root + '/' + id + path, {
        method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf }, body: JSON.stringify(body),
      }),
    onSettled: () => Promise.all([cache.invalidateQueries({queryKey:key}),
      ...['store-sales','store-overview','store-inventory'].map(k=>cache.invalidateQueries({queryKey:[k,user.id,org.id]})),
      cache.invalidateQueries({queryKey:['admin-notifications',user.id,org.id]})]),
  });
  const active = current.data;
  const expires = active?.reservationExpiresAt;
  const expired = !!expires && Date.parse(expires) <= Date.now();
  const total = active?.items.reduce((sum, item) => sum + BigInt(item.unitCents) * BigInt(item.quantity), 0n) ?? 0n;
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Pedidos da loja" description="Consulte solicitações de retirada e disponibilidade, acompanhe o estado e acesse as ações permitidas." />
    <div className="school-panel stock-actions">
      <label>Buscar pedido<input value={search} maxLength={160} placeholder="Nome, telefone ou referência" onChange={event => { setSearch(event.target.value); setPage(1); }}/></label>
      <label>Situação<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">Todas</option>
        {Object.entries(statuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
    </div>
    {orders.isPending ? <p role="status">Carregando pedidos…</p> : orders.isError ? <p role="alert">Pedidos indisponíveis.</p> :
      orders.data.items.length ? <SchoolTable label="Pedidos" columns={['Cliente', 'Origem', 'Situação', 'Ações']}>
        {orders.data.items.map(row => <tr key={row.id}><td>{row.customerName}</td><td>{row.availabilityInquiry ? 'Consulta de disponibilidade' : 'Pedido de retirada'}</td><td><SchoolStatus tone={['confirmed', 'ready', 'completed'].includes(row.status) ? 'positive' : row.status === 'cancelled' ? 'danger' : 'warning'}>{statuses[row.status as keyof typeof statuses]}</SchoolStatus></td>
          <td><button onClick={() => { change.reset(); select(row.id); }}>Abrir pedido</button></td></tr>)}
      </SchoolTable> : <p>Nenhum pedido nesta página.</p>}
    <div className="stock-actions">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page}</span>
      <button disabled={!orders.data?.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>
    {selected && <section className="school-panel" aria-labelledby="order-detail">
      <h2 id="order-detail">Detalhe do pedido</h2>
      <button onClick={() => select('')}>Fechar detalhe</button>
      {current.isPending && <p role="status">Carregando pedido…</p>}
      {current.isError && <p role="alert">Pedido indisponível.</p>}
      {active && <>
        <p>{active.customerName} · {active.phone} {active.email && '· ' + active.email}</p>
        {/^\d{10,13}$/.test(active.phone) && <a href={`https://wa.me/${active.phone.length <= 11 ? '55' : ''}${active.phone}`} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>}
        {active.message && <p>{active.message}</p>}
        {active.availabilityInquiry && <p>Consulta de disponibilidade. Confirme e reserve somente quando houver estoque.</p>}
        <p>{statuses[active.status as keyof typeof statuses]}{active.reservationExpiresAt && ' · Reserva até ' + new Date(active.reservationExpiresAt).toLocaleString('pt-BR')}</p>
        <ul>{active.items.map(item => <li key={item.id}>{item.quantity} × {[item.name, ...Object.values(item.attributes)].join(' · ')}</li>)}</ul>
        <p>Total do pedido <strong>R$ {(total / 100n).toLocaleString('pt-BR')},{(total % 100n).toString().padStart(2, '0')}</strong></p>
        {can('orders.manage') && <fieldset disabled={change.isPending}>
          <legend>Gerenciar pedido</legend>
          {['new', 'in_progress'].includes(active.status) && <button onClick={() => change.mutate({ id: active.id, path: '/reservation', method: 'POST', body: { revision: active.revision, action: 'confirm' } })}>{active.availabilityInquiry ? 'Converter em pedido e reservar' : 'Confirmar e reservar'}</button>}
          {active.status==="ready"&&active.linkedSale&&<button type="button" onClick={()=>{
            if(confirm("Confirmar retirada presencial do pedido pago?"))change.mutate({id:active.id,path:"/pickup",method:"POST",body:{revision:active.revision}})
          }}>Confirmar retirada</button>}
          {!active.linkedSale&&!['completed', 'cancelled'].includes(active.status) && <button onClick={() => {
            if (window.confirm('Cancelar o pedido e liberar a reserva?')) change.mutate({ id: active.id, path: '/reservation', method: 'POST', body: { revision: active.revision, action: 'cancel' } });
          }}>Cancelar pedido</button>}
          {expired && <button type="button" onClick={() => change.mutate({
            id: active.id, path: '/reservation', method: 'POST', body: { revision: active.revision, action: 'expire' },
          })}>Liberar reserva vencida</button>}
          <form className="stock-form" key={active.id + ':' + active.revision} onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            change.mutate({ id: active.id, path: '', method: 'PUT', body: { revision: active.revision, notes: data.get('notes'), status: data.get('status') || undefined } });
          }}>
            <label>Notas internas<textarea name="notes" defaultValue={active.notes} maxLength={4000}/></label>
            <label>Situação do pedido<select name="status">
              <option value="">Manter situação atual</option>
              {active.status === 'new' && <option value="in_progress">Em atendimento</option>}
              {expires && !expired && <>
                <option value="awaiting_payment">Aguardando pagamento</option>
                {active.status==="ready"&&<option value="ready">Pronto para retirada</option>}
              </>}
            </select></label>
            <button>Salvar pedido</button>
          </form>
          {expires && !expired && can('sales.manage') && can('payments.record') && <form className="stock-form" onSubmit={event => {
            event.preventDefault();
            if(!confirm("Confirmar pagamento externo, registrar a venda e baixar o estoque?"))return;
            const paymentMethod = new FormData(event.currentTarget).get('paymentMethod');
            change.mutate({ id: active.id, path: '/complete', method: 'POST', body: { revision: active.revision, paymentMethod,awaitPickup:active.pickupSupported } });
          }}>
            <label>Forma de pagamento<select name="paymentMethod">{Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <button>{active.pickupSupported?'Registrar pagamento e liberar retirada':'Registrar pagamento e concluir retirada'}</button>
          </form>}
        </fieldset>}
        {change.isError && <p role="alert">{change.error instanceof Error ? change.error.message : 'Não foi possível atualizar.'}</p>}
        {change.isSuccess && <p role="status">Pedido atualizado.</p>}
      </>}
    </section>}
  </section>;
}
