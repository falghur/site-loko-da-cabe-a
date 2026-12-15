import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button, Loading } from "../../../components/ui";
import type { Catalog, Entry } from "./api";
import { useInventory } from "./context";
import { Modal, PageButtons, Picker, Problem } from "./ui";

import { catalogLabels } from "./navigation";
const singular = { brands: "marca", models: "modelo", features: "equipamento" };

export function EntryDialog({ kind, entry, startBrand, startCategory, close, saved }: {
  kind: Catalog; entry?: Entry; startBrand?: string; startCategory?: string;
  close: () => void; saved: (entry: Entry) => void;
}) {
  const { api, categories, invalidate } = useInventory();
  const [brand, setBrand] = useState(entry?.brandId ?? startBrand ?? "");
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: (body: object) => api.saveEntry(kind, body, entry?.id) });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const selected = data.getAll("categories").map(String);
    if (!name || (kind === "models" && (!brand || !selected.length))) {
      setError("Informe o nome e, para modelos, a marca e pelo menos uma categoria.");
      return;
    }
    setError("");
    const body = { name, active: entry?.active ?? true,
      ...(kind === "models" ? { brandId: brand, categories: selected } : {}),
      ...(kind === "features" ? { category: data.get("category") || null } : {}) };
    mutation.mutate(body, { onSuccess: (value) => { void invalidate(); saved(value); } });
  }
  return <Modal drawer title={`${entry ? "Editar" : "Cadastrar"} ${singular[kind]}`} close={close} busy={mutation.isPending}>
    <form className="stock-dialog-form" onSubmit={submit}>
      <label className="field">Nome<input autoFocus className="input" name="name" defaultValue={entry?.name} required maxLength={100} /></label>
      {kind === "models" && <>
        <Picker kind="brands" label="Marca do modelo" value={brand} active={!entry} onChange={(value) => setBrand(value?.id ?? "")} />
        <fieldset className="stock-checks"><legend>Categorias aplicáveis</legend>
          {categories.data?.map(({ key, label }) => <label key={key}><input name="categories" type="checkbox" value={key}
            defaultChecked={entry?.categories?.includes(key) ?? key === startCategory} /> {label}</label>)}
        </fieldset>
      </>}
      {kind === "features" && <label className="field">Categoria do equipamento<select name="category" defaultValue={entry?.category ?? startCategory ?? ""}>
        <option value="">Todas as categorias</option>{categories.data?.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
      </select></label>}
      {error && <p className="error" role="alert">{error}</p>}
      {mutation.isError && <Problem error={mutation.error} />}
      <div className="stock-actions"><Button onClick={close} disabled={mutation.isPending}>Cancelar</Button>
        <Button type="submit" className="primary" disabled={mutation.isPending}>{mutation.isPending ? "Salvando…" : "Salvar"}</Button></div>
    </form>
  </Modal>;
}

export function CatalogPage({ kind }: { kind: Catalog }) {
  const { api, key, allowed, categories, invalidate } = useInventory();
  const [query, setQuery] = useState({ search: "", active: "", page: 1 });
  const [editing, setEditing] = useState<Entry | "new" | null>(null);
  const [confirmation, setConfirmation] = useState<Entry | "starter" | null>(null);
  const [notice, setNotice] = useState("");
  const manage = allowed("catalog.manage");
  const entries = useQuery({ queryKey: [...key, "catalog", kind, query], queryFn: ({ signal }) => api.catalog(kind, query, signal) });
  const change = useMutation({ mutationFn: async (selected: Entry | "starter") => {
    if (selected === "starter") {
      const result = await api.seed();
      return `${result.modelsCreated} modelos adicionados ao catálogo.`;
    }
    if (selected.active) await api.deactivate(kind, selected.id);
    else await api.saveEntry(kind, { name: selected.name, active: true,
      ...(kind === "models" ? { brandId: selected.brandId, categories: selected.categories } : {}),
      ...(kind === "features" ? { category: selected.category } : {}) }, selected.id);
    return selected.active ? "Entrada desativada." : "Entrada reativada.";
  }, onSuccess: (text) => { void invalidate(); setConfirmation(null); setNotice(text); } });
  const type = (key: string) => categories.data?.find((item) => item.key === key)?.label ?? key;
  return <div className="stock-page">
    <header className="stock-header"><div><h1>{catalogLabels[kind]}</h1><p>Catálogo da organização ativa.</p></div>
      {manage && <div className="stock-actions">{kind === "brands" && <Button onClick={() => { change.reset(); setConfirmation("starter"); }}>Importar catálogo inicial</Button>}
        <Button className="primary" onClick={() => setEditing("new")}><Plus size={18} /> Cadastrar {singular[kind]}</Button></div>}
    </header>
    <form className="stock-filter-top stock-filters stock-catalog-filters" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setQuery({ search: String(data.get("search")).trim(), active: String(data.get("active")), page: 1 });
    }}>
      <label className="field">Buscar {catalogLabels[kind].toLowerCase()}<input className="input" name="search" maxLength={100} /></label>
      <div className="field"><label htmlFor="catalog-active">Situação</label><select id="catalog-active" name="active"><option value="">Todas</option><option value="true">Ativas</option><option value="false">Inativas</option></select></div>
      <Button type="submit" className="primary">Buscar</Button>
    </form>
    {notice && <p role="status" className="loading">{notice}</p>}
    {entries.isPending && <Loading>Carregando catálogo…</Loading>}
    {entries.isError && <Problem error={entries.error} retry={() => void entries.refetch()} />}
    {entries.data && <><ul className="stock-catalog">{entries.data.items.map((entry) => <li key={entry.id}>
      <div><strong>{entry.name}</strong>
        {kind === "models" && entry.brandId && <small>{entry.brand}</small>}
        {kind !== "brands" && <small>{entry.categories?.map(type).join(", ") || (entry.category ? type(entry.category) : "Todas as categorias")}</small>}</div>
      <span className="stock-badge" data-status={entry.active ? "available" : ""}>{entry.active ? "Ativo" : "Inativo"}</span>
      {manage && <div className="stock-actions"><Button onClick={() => setEditing(entry)}>Editar</Button>
        <Button onClick={() => { change.reset(); setConfirmation(entry); }}>{entry.active ? "Desativar" : "Reativar"}</Button></div>}
    </li>)}</ul>{!entries.data.items.length && <div className="stock-empty">Nenhum resultado.</div>}
      <PageButtons page={query.page} hasMore={entries.data.hasMore} setPage={(page) => setQuery({ ...query, page })} /></>}
    {manage && editing && <EntryDialog kind={kind} entry={editing === "new" ? undefined : editing}
      close={() => setEditing(null)} saved={() => { setEditing(null); setNotice("Entrada salva."); }} />}
    {manage && confirmation && <Modal title={confirmation === "starter" ? "Importar catálogo inicial" : confirmation.active ? "Desativar entrada" : "Reativar entrada"}
      close={() => setConfirmation(null)} busy={change.isPending}>
      <p>{confirmation === "starter" ? "O catálogo inicial adiciona apenas marcas e modelos de referência ainda ausentes."
        : confirmation.active ? "A entrada ficará indisponível para novas associações. Veículos já vinculados conservarão o registro."
          : "A entrada voltará a ficar disponível para novas associações compatíveis."}</p>
      {change.isError && <Problem error={change.error} />}
      <div className="stock-actions"><Button onClick={() => setConfirmation(null)} disabled={change.isPending}>Cancelar</Button>
        <Button className="primary" disabled={change.isPending} onClick={() => change.mutate(confirmation)}>Confirmar</Button></div>
    </Modal>}
  </div>;
}
