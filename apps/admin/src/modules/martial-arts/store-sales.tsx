import { useScope } from "./context";
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { Feedback, Loading, PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolBack, SchoolTable } from './school-ui';

const sale = z.object({ id: z.uuid(), netCents: z.string().regex(/^\d+$/), createdAt: z.string() });
const listing = z.object({ items: z.array(sale), hasNext: z.boolean() });
const receipt = sale.extend({
  reversedAt: z.string().nullable(),
  items: z.array(z.object({
    id: z.uuid(), name: z.string(), sku: z.string(), quantity: z.number(),
    unitCents: z.string().regex(/^\d+$/), discountCents: z.string().regex(/^\d+$/),
    attributes: z.record(z.string(), z.string()),
  })),
});
const path = '/martial-arts/store/sales';
type Props = { org: Organization; user: Identity };

function money(value: string) {
  const cents = BigInt(value);
  return `R$ ${(cents / 100n).toLocaleString('pt-BR')},${(cents % 100n).toString().padStart(2, '0')}`;
}

export function StoreSalesList({ org, user }: Props) {
  const [page, setPage] = useState(1);
  const scope=useScope();
  const result = useQuery({
    queryKey: ['store-sales', user.id, org.id, page, scope.studentId],
    queryFn: async ({ signal }) => listing.parse(await (await adminRequest(
      `/admin/martial-arts/${org.id}/store/sales?page=${page}${scope.studentId?'&studentId='+scope.studentId:''}`, { signal },
    )).json()),
  });
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Vendas da loja" description="Consulte os comprovantes e acompanhe as vendas registradas no caixa." />
    {["sales.manage", "inventory.read", "payments.record"].every(permission => org.permissions.includes("martial_arts.store." + permission)) && <Link className="button" to={path + "/new"}>Nova venda</Link>}
    {result.isPending ? <Loading>Carregando vendas…</Loading> : result.isError
      ? <Feedback title="Vendas indisponíveis" error><button onClick={() => void result.refetch()}>Tentar novamente</button></Feedback>
      : <>
        {result.data.items.length ? <section className="school-panel"><SchoolTable label="Vendas" columns={['Data', 'Total', 'Ações']}>
          {result.data.items.map(item => <tr key={item.id}>
            <td>{new Date(item.createdAt).toLocaleString('pt-BR')}</td>
            <td>{money(item.netCents)}</td>
            <td><Link className="button" to={`${path}/${item.id}`}>Ver venda</Link></td>
          </tr>)}
        </SchoolTable></section> : <p className="school-empty-state">Nenhuma venda nesta página.</p>}
        <div className="stock-actions">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
          <span>Página {page}</span>
          <button disabled={!result.data.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
        </div>
      </>}
  </section>;
}

export function StoreSaleReceipt({ org, user }: Props) {
  const { id } = useParams();
  const result = useQuery({
    queryKey: ['store-sale', user.id, org.id, id],
    queryFn: async ({ signal }) => receipt.parse(await (await adminRequest(
      `/admin/martial-arts/${org.id}/store/sales/${z.uuid().parse(id)}`, { signal },
    )).json()),
  });
  const client = useQueryClient();
  const reversal = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => adminRequest(
      `/admin/martial-arts/${org.id}/store/sales/${id}/reversal`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
        body: JSON.stringify({ reason }) },
    ),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['store-sale', user.id, org.id, id] }),
        client.invalidateQueries({ queryKey: ['store-overview', user.id, org.id] }),
        client.invalidateQueries({ queryKey: ['store-inventory', user.id, org.id] }),
      ]);
    },
  });
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Comprovante interno de venda" description="Documento interno sem valor fiscal." />
    <SchoolBack to={path}>Voltar às vendas</SchoolBack>
    {result.isPending ? <Loading>Carregando venda…</Loading> : result.isError
      ? <Feedback title="Venda indisponível" error/>
      : <>
        <p>Documento sem valor fiscal.</p>
        <p>Referência {result.data.id} · {new Date(result.data.createdAt).toLocaleString('pt-BR')}</p>
        <section className="school-panel"><SchoolTable label="Itens da venda" columns={['Produto', 'SKU', 'Quantidade', 'Preço unitário', 'Desconto']}>
          {result.data.items.map(item => <tr key={item.id}>
            <td>{[item.name, ...Object.values(item.attributes)].join(' · ')}</td>
            <td>{item.sku}</td><td>{item.quantity}</td>
            <td>{money(item.unitCents)}</td><td>{money(item.discountCents)}</td>
          </tr>)}
        </SchoolTable></section>
        <p><strong>Total {money(result.data.netCents)}</strong></p>
        {result.data.reversedAt && <p role="status">
          Venda estornada em {new Date(result.data.reversedAt).toLocaleString('pt-BR')}.
        </p>}
        {!result.data.reversedAt && org.permissions.includes('martial_arts.store.financial.correct') &&
          <form className="stock-form" onSubmit={event => {
            event.preventDefault();
            const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
            if (reason && window.confirm('Estornar integralmente esta venda e devolver os itens ao estoque?')) {
              reversal.mutate({ id: result.data.id, reason });
            }
          }}>
            <fieldset disabled={reversal.isPending}>
              <legend>Estorno integral</legend>
              <label>Motivo do estorno<textarea name="reason" maxLength={500} required/></label>
              <button>Registrar estorno</button>
            </fieldset>
          </form>}
        {reversal.isError && <p role="alert">{reversal.error.message}</p>}
        <button type="button" onClick={() => window.print()}>Imprimir comprovante</button>
      </>}
  </section>;
}
