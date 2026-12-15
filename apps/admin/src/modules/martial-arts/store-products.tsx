import { Modal } from "../../components/modal";
import { StorePhotos } from "./store-photos";
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolBack, SchoolStatus, SchoolTable } from './school-ui';
import { parseStoreMoney, StoreMoneyInput } from './store-money';

const product = z.object({
  id: z.uuid(), name: z.string(), slug: z.string(), active: z.boolean(), published: z.boolean(), revision: z.number(),
  categoryAvailable: z.boolean(), activeSellables: z.number().int().nonnegative(),
  categoryId: z.uuid(), disciplineIds: z.array(z.uuid()), summary: z.string(), description: z.string(),
  priceCents: z.string().regex(/^\d+$/), featured: z.boolean(), publicOrderable: z.boolean(),
});
const listing = z.object({ items: z.array(product), hasNext: z.boolean() });
const categories = z.array(z.object({ id: z.uuid(), name: z.string(), active: z.boolean() }));
const disciplines = z.array(z.object({ id: z.uuid(), name: z.string() }));

const variation = z.object({
  id: z.uuid(), sku: z.string(), attributes: z.record(z.string(), z.string()),
  priceCents: z.string().nullable(), minimum: z.number(), active: z.boolean(), revision: z.number(),
});

export function StoreProducts({ org, user }: { org: Organization; user: Identity }) {
  const [variantCount, setVariantCount] = useState(0);
  const [attributes, setAttributes] = useState(['tamanho']);
  const [open, setOpen] = useState(useLocation().hash === "#novo-produto");
  const [editing, setEditing] = useState<z.infer<typeof product> | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [moneyError, setMoneyError] = useState('');
  const root = `/admin/martial-arts/${org.id}/store`;
  const key = ['store-products', user.id, org.id];
  const client = useQueryClient();
  const manage = org.permissions.includes('martial_arts.store.products.manage');
  const settingsKey = ['store-settings', user.id, org.id];
  const manageSettings = org.permissions.includes('martial_arts.store.settings.manage');
  const settings = useQuery({
    queryKey: settingsKey,
    enabled: manageSettings,
    queryFn: async ({ signal }) => z.object({
      enabled: z.boolean(), revision: z.number().int().nonnegative(),
    }).parse(await (await adminRequest(root + '/settings', { signal })).json()),
  });
  const toggleStore = useMutation({
    mutationFn: (current: { enabled: boolean; revision: number }) => adminRequest(root + '/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
      body: JSON.stringify({ enabled: !current.enabled, revision: current.revision }),
    }),
    onSettled: () => client.invalidateQueries({ queryKey: settingsKey }),
  });
  const products = useQuery({
    queryKey: [...key, search, page],
    queryFn: async ({ signal }) => listing.parse(await (await adminRequest(
      root + '/products?' + new URLSearchParams({ search, page: String(page) }), { signal },
    )).json()),
  });
  const groups = useQuery({
    queryKey: ['store-categories', user.id, org.id],
    enabled: manage,
    queryFn: async ({ signal }) => categories.parse(await (await adminRequest(root + '/categories', { signal })).json()),
  });
  const schoolDisciplines = useQuery({
    queryKey: ['store-disciplines', user.id, org.id],
    enabled: manage,
    queryFn: async ({ signal }) => disciplines.parse(await (await adminRequest(root + '/disciplines', { signal })).json()),
  });
  const save = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body: object }) => adminRequest(root + path, {
      method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf }, body: JSON.stringify(body),
    }),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const variations = useQuery({
    queryKey: [...key, 'variations', editing?.id],
    enabled: !!editing,
    queryFn: async ({ signal }) => z.array(variation).parse(await (await adminRequest(
      root + '/products/' + editing?.id + '/sellables', { signal },
    )).json()),
  });
  const costs = useQuery({
    queryKey: [...key, 'costs', editing?.id],
    enabled: !!editing && org.permissions.includes('martial_arts.store.reports.cost'),
    queryFn: async ({ signal }) => z.array(z.object({
      sellableId: z.uuid().nullable(), costCents: z.string().regex(/^\d+$/).nullable(), revision: z.number(),
    })).parse(await (await adminRequest(root + '/products/' + editing?.id + '/costs', { signal })).json()),
  });
  const variationAttributes = Object.keys(variations.data?.[0]?.attributes ?? {});
  function closeEditor() {
    setOpen(false); setEditing(null); setVariantCount(0); setMoneyError(""); save.reset();
  }
  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Produtos da loja" description="O cadastro salva primeiro como rascunho. Adicione fotos e estoque antes de publicar na vitrine." actions={manage ? <button className="button primary" onClick={() => { closeEditor(); setOpen(true); }}>Cadastrar produto</button> : undefined} />
    <SchoolBack to="/martial-arts/store">Voltar à loja</SchoolBack>
    {manageSettings && <section aria-label="Configuração da vitrine">
      {settings.isPending && <p role="status">Carregando configuração da vitrine…</p>}
      {settings.isError && <p role="alert">Configuração da vitrine indisponível.</p>}
      {settings.data && <div className="stock-actions">
        <p>Vitrine pública {settings.data.enabled ? 'habilitada' : 'desabilitada'}.</p>
        <button type="button" disabled={toggleStore.isPending} onClick={() => {
          if (settings.data) toggleStore.mutate(settings.data);
        }}>{settings.data.enabled ? 'Desabilitar vitrine' : 'Habilitar vitrine'}</button>
      </div>}
      {toggleStore.isError && <p role="alert">{toggleStore.error.message}</p>}
    </section>}
    {!open && save.isError && <p role="alert">{save.error.message}</p>}
    {!open && save.isSuccess && <p role="status">Produto atualizado.</p>}
    <label className="field school-search">Buscar produto<input maxLength={160} placeholder="Nome ou SKU" value={search} onChange={event => {
      setSearch(event.currentTarget.value); setPage(1);
    }}/></label>
    {products.isPending ? <p role="status">Carregando produtos…</p> : products.isError ? <p role="alert">Produtos indisponíveis.</p> :
      products.data.items.length ? <section className="school-panel"><SchoolTable label="Produtos" columns={['Nome', 'Endereço', 'Situação', 'Ações']}>
        {products.data.items.map(row => <tr key={row.id}>
          <td>{row.name}</td><td>{row.slug}</td><td><div className="school-action-row"><SchoolStatus tone={row.active ? 'positive' : 'neutral'}>{row.active ? 'Ativo' : 'Inativo'}</SchoolStatus><SchoolStatus tone={row.published ? 'positive' : 'warning'}>{row.published ? 'Publicado' : 'Rascunho'}</SchoolStatus></div></td>
          <td>{manage && <div className="stock-actions">
            <button disabled={save.isPending} onClick={() => { save.reset(); setEditing(row); setOpen(true); }}>Editar</button>
            <button disabled={save.isPending || (!row.published && (!row.active || !row.categoryAvailable || row.activeSellables === 0))} title={!row.published && !settings.data?.enabled ? 'A vitrine está desabilitada; publicar não torna o item visível até habilitá-la.' : undefined} onClick={() => save.mutate({
              path: '/products/' + row.id + '/visibility', method: 'PUT',
              body: { active: !row.active, published: row.published, revision: row.revision },
            })}>{row.active ? 'Desativar' : 'Reativar'}</button>
            <button disabled={save.isPending} onClick={() => save.mutate({
            path: '/products/' + row.id + '/visibility', method: 'PUT',
            body: { active: row.active, published: !row.published, revision: row.revision },
          })}>{row.published ? 'Retirar da vitrine' : 'Publicar na loja'}</button>
            {!row.published && (!row.active || !row.categoryAvailable || row.activeSellables === 0) && <small role="status">Para publicar: {[
              ...(!row.active ? ['ative o produto'] : []), ...(!row.categoryAvailable ? ['ative a categoria'] : []),
              ...(row.activeSellables === 0 ? ['ative ao menos um SKU'] : []),
            ].join(', ')}.</small>}
            {settings.data?.enabled && row.active && row.published && <a className="button" href={`http://localhost:4322/loja/${row.slug}/`} target="_blank" rel="noopener noreferrer">Visualizar na loja</a>}
          </div>}</td>
        </tr>)}
      </SchoolTable></section> : <p className="school-empty-state">Nenhum produto encontrado.</p>}
    <div className="stock-actions">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <button disabled={!products.data?.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>
    {manage && open && <Modal drawer title={editing ? "Editar produto" : "Cadastrar produto"} busy={save.isPending} close={closeEditor}>
    <div className="product-editor">
    <form key={editing?.id ?? 'new'} className="stock-form school-panel" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const field = (name: string) => String(data.get(name) ?? '').trim();
      if (!editing && variantCount > 0 && new Set(attributes).size !== attributes.length) {
        return;
      }
      let priceCents: number;
      let sellables: { sku: string; attributes: Record<string, string>; priceCents?: number | null }[] = [];
      try {
        priceCents = parseStoreMoney(field('price'));
        if (!editing) sellables = variantCount === 0 ? [{ sku: field('sku'), attributes: {} }] :
          Array.from({ length: variantCount }, (_, index) => ({
            sku: field('sku-' + index),
            attributes: Object.fromEntries(attributes.map((name, position) => [name, field(`value-${index}-${position}`)])),
            priceCents: field('price-' + index) ? parseStoreMoney(field('price-' + index)) : null,
          }));
        setMoneyError('');
      } catch (error) { setMoneyError(error instanceof Error ? error.message : 'Confira os valores informados.'); return; }
      const fields = {
        name: field('name'), categoryId: field('category'), summary: field('summary'),
        description: field('description'), priceCents,
        disciplineIds: data.getAll('disciplineId').map(String),
        featured: data.has('featured'), publicOrderable: data.has('orderable'),
        active: editing?.active ?? true,
      };
      save.mutate(editing ? {
        path: '/products/' + editing.id, method: 'PUT', body: { ...fields, revision: editing.revision },
      } : {
        path: '/products', method: 'POST', body: {
          ...fields, active: undefined, slug: field('slug'),
          sellables,
        },
      }, { onSuccess: async response => {
        if (editing) {
          const updated = z.object({ revision: z.number().int().positive() }).parse(await response.json());
          setEditing(current => current?.id === editing.id ? { ...current, revision: updated.revision } : current);
          return;
        }
        const created = z.object({ id: z.uuid(), revision: z.number().int().positive() }).parse(await response.json());
        setEditing({ id: created.id, name: fields.name, slug: field('slug'), categoryId: fields.categoryId,
          disciplineIds: fields.disciplineIds, summary: fields.summary, description: fields.description,
          priceCents: String(fields.priceCents), featured: fields.featured, publicOrderable: fields.publicOrderable,
          active: true, published: false, revision: created.revision, categoryAvailable: true, activeSellables: 1 });
        setVariantCount(0);
      } });
    }}>
      <fieldset id="novo-produto" disabled={save.isPending}>
        <legend>{editing ? `Editar produto · ${editing.published ? 'Publicado' : 'Rascunho'}` : 'Cadastrar produto — será salvo como rascunho'}</legend>
        <fieldset className="school-form-section">
          <legend>Identificação e associação</legend>
        <label>Nome<input name="name" required maxLength={160} defaultValue={editing?.name}/></label>
        {!editing && <label>Endereço público<input name="slug" required maxLength={180} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="nome-do-produto"/></label>}
        <label>Categoria<select name="category" required defaultValue={editing?.categoryId ?? ''}><option value="">Selecione</option>
          {groups.data?.filter(group => group.active).map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select></label>
        {groups.isError && <p role="alert">Categorias indisponíveis.</p>}
        <fieldset>
          <legend>Modalidades relacionadas (opcional)</legend>
          <small>O produto aparecerá quando a pessoa filtrar a loja por uma dessas modalidades.</small>
          {schoolDisciplines.data?.length ? schoolDisciplines.data.map(discipline => <label key={discipline.id}>
            <input type="checkbox" name="disciplineId" value={discipline.id}
              defaultChecked={editing?.disciplineIds.includes(discipline.id)}/>{discipline.name}
          </label>) : <p>{schoolDisciplines.isPending ? 'Carregando modalidades…' : 'Cadastre modalidades para relacioná-las aos produtos.'}</p>}
          {!!editing?.disciplineIds.some(id => !schoolDisciplines.data?.some(discipline => discipline.id === id)) &&
            <p>Vínculos com modalidades históricas serão preservados e não aparecerão na loja pública.</p>}
          {schoolDisciplines.isError && <p role="alert">Modalidades indisponíveis.</p>}
        </fieldset>
        </fieldset>
        <fieldset className="school-form-section">
          <legend>Descrição</legend>
        <label>Resumo<textarea name="summary" maxLength={500} defaultValue={editing?.summary}/></label>
        <label>Descrição completa<textarea name="description" maxLength={10000} defaultValue={editing?.description}/></label>
        </fieldset>
        <fieldset className="school-form-section">
          <legend>Preço e variações</legend>
        {!editing && <fieldset>
          <legend>SKUs e variações</legend>
          <label>Formato do produto<select value={variantCount === 0 ? 'simple' : 'variants'} onChange={event =>
            setVariantCount(event.currentTarget.value === 'simple' ? 0 : 1)}>
            <option value="simple">Produto simples</option>
            <option value="variants">Produto com variações</option>
          </select></label>
          {variantCount === 0 ? <label>SKU<input name="sku" required maxLength={80}/></label> : <>
            {attributes.map((attribute, position) => <label key={position}>Atributo {position + 1}
              <input name={'attribute-' + position} required value={attribute} onChange={event => {
                const value = event.currentTarget.value;
                setAttributes(current => current.map((entry, index) => index === position ? value : entry));
              }} pattern={String.raw`[a-z][a-z0-9_\-]{0,39}`} maxLength={40} placeholder="tamanho"/>
            </label>)}
            {new Set(attributes).size !== attributes.length && <p role="alert">Use nomes diferentes para os atributos.</p>}
            <button type="button" disabled={attributes.length >= 8} onClick={() => setAttributes(current => [...current, ''])}>Adicionar atributo</button>
            <button type="button" disabled={attributes.length <= 1} onClick={() => setAttributes(current => current.slice(0, -1))}>Remover último atributo</button>
            {Array.from({ length: variantCount }, (_, index) => <fieldset key={index}>
              <legend>Variação {index + 1}</legend>
              {attributes.map((attribute, position) => <label key={position}>{attribute || `Valor do atributo ${position + 1}`}
                <input name={`value-${index}-${position}`} required maxLength={80}/>
              </label>)}
              <label>SKU<input name={'sku-' + index} required maxLength={80}/></label>
              <label>Preço próprio (R$ · opcional)
                <StoreMoneyInput name={'price-' + index} placeholder="Ex.: 149,90"/>
              </label>
            </fieldset>)}
            <button type="button" disabled={variantCount >= 100} onClick={() => setVariantCount(count => count + 1)}>Adicionar variação</button>
            <button type="button" disabled={variantCount <= 1} onClick={() => setVariantCount(count => count - 1)}>Remover última variação</button>
          </>}
        </fieldset>}
        <label>Preço (R$)<StoreMoneyInput name="price" cents={editing?.priceCents} placeholder="Ex.: 149,90" required/></label>
        </fieldset>
        <fieldset className="school-form-section">
          <legend>Publicação e pedidos</legend>
        {editing && <label><input type="checkbox" name="active" defaultChecked={editing.active}/> Produto ativo</label>}
        <label><input type="checkbox" name="featured" defaultChecked={editing?.featured}/> Destacar na vitrine</label>
        <label><input type="checkbox" name="orderable" defaultChecked={editing?.publicOrderable}/> Aceitar pedidos pelo site</label>
        </fieldset>
        <button disabled={!editing && variantCount > 0 && new Set(attributes).size !== attributes.length}>{editing ? 'Salvar alterações' : 'Salvar rascunho e adicionar fotos'}</button>
        {editing && <p role="status">Rascunho salvo. Adicione fotos abaixo e configure o estoque. Para publicar, mantenha o produto ativo, a categoria ativa e ao menos um SKU ativo; estoque zerado não impede publicação.</p>}
        {editing && <button type="button" onClick={closeEditor}>Cancelar edição</button>}
      </fieldset>
    </form>
    {editing && <StorePhotos key={editing.id} org={org} user={user} productId={editing.id} variants={variations.data ?? []}/>}
    {editing && <section className="school-panel">
      <h2>SKUs e variações de {editing.name}</h2>
      {variations.isPending && <p role="status">Carregando variações…</p>}
      {variations.isError && <p role="alert">Variações indisponíveis.</p>}
      {variations.data?.map(row => <form key={row.id + ':' + row.revision} className="stock-form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const price = String(data.get('price') ?? '');
        let priceCents: number | null;
        try { priceCents = price ? parseStoreMoney(price) : null; setMoneyError(''); }
        catch (error) { setMoneyError(error instanceof Error ? error.message : 'Preço inválido.'); return; }
        save.mutate({
          path: '/products/' + editing.id + '/sellables/' + row.id,
          method: 'PUT',
          body: { sku: data.get('sku'), priceCents,
            minimum: Number(data.get('minimum')), active: data.has('active'), revision: row.revision },
        });
      }}>
        <fieldset disabled={save.isPending}>
          <legend>{Object.entries(row.attributes).map(([name, value]) => name + ': ' + value).join(' · ') || 'Produto simples'}</legend>
          <label>SKU<input name="sku" required maxLength={80} defaultValue={row.sku}/></label>
          <label>Preço próprio (R$)<StoreMoneyInput name="price" cents={row.priceCents} placeholder="Usar preço do produto"/></label>
          <label>Estoque mínimo<input name="minimum" type="number" min="0" max="1000000" step="1" required defaultValue={row.minimum}/></label>
          <label><input name="active" type="checkbox" defaultChecked={row.active}/> Item ativo</label>
          <button>Salvar SKU</button>
        </fieldset>
      </form>)}
      {costs.isError && <p role="alert">Custos de aquisição indisponíveis.</p>}
      {costs.data && <section aria-label="Custos de aquisição">
        <h3>Custos de aquisição</h3>
        {costs.data.map(row => {
          const sku = variations.data?.find(item => item.id === row.sellableId)?.sku;
          if (row.sellableId && !sku) return null;
          return <form key={(row.sellableId ?? 'base') + ':' + row.revision} className="stock-form" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const cost = String(data.get('cost') ?? '');
            let costCents: number | null;
            try { costCents = cost ? parseStoreMoney(cost) : null; setMoneyError(''); }
            catch (error) { setMoneyError(error instanceof Error ? error.message : 'Custo inválido.'); return; }
            save.mutate({
              path: '/products/' + editing.id + '/costs', method: 'PUT',
              body: { sellableId: row.sellableId, costCents, revision: row.revision },
            }, { onSuccess: () => {
              if (row.sellableId === null) setEditing(current => current?.id === editing.id
                ? { ...current, revision: row.revision + 1 } : current);
            } });
          }}>
            <fieldset disabled={save.isPending}>
              <legend>{sku ? 'Custo do SKU ' + sku : 'Custo base do produto'}</legend>
              <label>Custo de aquisição (R$ · opcional)
                <StoreMoneyInput name="cost" cents={row.costCents} placeholder={sku ? 'Usar custo base' : 'Sem custo cadastrado'}/>
              </label>
              <button>Salvar custo</button>
            </fieldset>
          </form>;
        })}
      </section>}
      {variationAttributes.length > 0 && <form key={editing.id} className="stock-form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const price = String(data.get('price') ?? '');
        let priceCents: number | null;
        try { priceCents = price ? parseStoreMoney(price) : null; setMoneyError(''); }
        catch (error) { setMoneyError(error instanceof Error ? error.message : 'Preço inválido.'); return; }
        save.mutate({
          path: '/products/' + editing.id + '/sellables',
          method: 'POST',
          body: {
            sku: data.get('sku'),
            attributes: Object.fromEntries(variationAttributes.map((name, index) => [name, data.get('attribute-' + index)])),
            priceCents,
            minimum: Number(data.get('minimum')),
          },
        }, { onSuccess: () => form.reset() });
      }}>
        <fieldset disabled={save.isPending}>
          <legend>Nova combinação</legend>
          {variationAttributes.map((name, index) => <label key={name}>{name}
            <input name={'attribute-' + index} required maxLength={80}/>
          </label>)}
          <label>SKU<input name="sku" required maxLength={80}/></label>
          <label>Preço próprio (R$ · opcional)
            <StoreMoneyInput name="price" placeholder="Usar preço do produto"/>
          </label>
          <label>Estoque mínimo<input name="minimum" type="number" min="0" max="1000000" step="1" defaultValue="0" required/></label>
          <button>Salvar nova combinação</button>
        </fieldset>
      </form>}
    </section>}
    {moneyError && <p role="alert">{moneyError}</p>}
    {save.isSuccess && <p role="status">{editing ? 'Produto atualizado.' : 'Rascunho criado.'}</p>}
    {save.isError && <p role="alert">{save.error.message}</p>}
    </div></Modal>}
  </section>;
}
