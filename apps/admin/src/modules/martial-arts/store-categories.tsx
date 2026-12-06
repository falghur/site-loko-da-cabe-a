import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolBack, SchoolStatus, SchoolTable } from './school-ui';

const category = z.object({ id: z.uuid(), name: z.string(), active: z.boolean(), revision: z.number() });
type Category = z.infer<typeof category>;

export function StoreCategories({ org, user }: { org: Organization; user: Identity }) {
  const [editing, edit] = useState<Category | null>(null);
  const cache = useQueryClient();
  const key = ['store-categories', user.id, org.id];
  const root = `/admin/martial-arts/${org.id}/store/categories`;
  const canManage = org.permissions.includes('martial_arts.store.categories.manage');
  const result = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => z.array(category).parse(await (await adminRequest(root, { signal })).json()),
  });
  const save = useMutation({
    mutationFn: ({ current, name, active }: { current: Category | null; name: string; active: boolean }) =>
      adminRequest(current ? root + '/' + current.id : root, {
        method: current ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
        body: JSON.stringify(current ? { name, active, revision: current.revision } : { name }),
      }),
    onSuccess: async () => { edit(null); await cache.invalidateQueries({ queryKey: key }); },
    onError: () => cache.invalidateQueries({ queryKey: key }),
  });
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Categorias da loja" description="Organize os produtos sem alterar suas associações existentes." />
    <SchoolBack to="/martial-arts/store">Voltar à loja</SchoolBack>
    {result.isPending ? <p role="status">Carregando categorias…</p> : result.isError ? <p role="alert">Categorias indisponíveis.</p> :
      result.data.length ? <SchoolTable label="Categorias" columns={['Nome', 'Situação', 'Ações']}>
        {result.data.map(row => <tr key={row.id}><td>{row.name}</td><td><SchoolStatus tone={row.active ? 'positive' : 'neutral'}>{row.active ? 'Ativa' : 'Inativa'}</SchoolStatus></td>
          <td>{canManage && <button disabled={save.isPending} onClick={() => { save.reset(); edit(row); }}>Editar</button>}</td></tr>)}
      </SchoolTable> : <p>Nenhuma categoria cadastrada.</p>}
    {canManage && <form key={editing?.id ?? (save.isSuccess ? save.submittedAt : 'new')} className="stock-form school-panel" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      save.mutate({ current: editing, name: String(data.get('name')).trim(), active: data.has('active') });
    }}>
      <fieldset disabled={save.isPending}>
        <legend>{editing ? 'Editar categoria' : 'Nova categoria'}</legend>
        <label>Nome<input name="name" required maxLength={120} defaultValue={editing?.name ?? ''}/></label>
        {editing && <label><input name="active" type="checkbox" defaultChecked={editing.active}/> Categoria ativa</label>}
        <button>{save.isPending ? 'Salvando…' : 'Salvar categoria'}</button>
        {editing && <button type="button" onClick={() => edit(null)}>Cancelar edição</button>}
      </fieldset>
    </form>}
    {save.isSuccess && <p role="status">Categoria salva.</p>}
    {save.isError && <p role="alert">{save.error.message}</p>}
  </section>;
}
