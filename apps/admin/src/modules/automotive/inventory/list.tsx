import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { ImageOff, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigationType, useSearchParams } from "react-router-dom";
import { Button, Loading, PageHeading } from "../../../components/ui";
import { publications, statuses, type Entry, type Vehicle } from "./api";
import { Discovery } from "./records";
import { useInventory } from "./context";
import { date, formatPrice, parsePrice } from "./format";
import { Badges, PageButtons, Picker, Problem } from "./ui";

const base = "/automotive/vehicles";
const keys = ["search", "category", "brandId", "modelId", "status", "publication", "archived", "minPrice", "maxPrice", "sort", "page", "pageSize"];
export function vehicleName(entry: Vehicle) {
  return [entry.brand, entry.model, entry.version].filter(Boolean).join(" ") || "Veículo sem identificação";
}

export function InventoryList() {
  const { api, key, allowed, categories } = useInventory();
  const [params, setParams] = useSearchParams();
  const [filterError, setFilterError] = useState("");
  const query = useMemo(
    () => Object.fromEntries(keys.flatMap((name) => params.has(name) ? [[name, params.get(name) ?? ""]] : [])),
    [params],
  );
  const results = useQuery({ queryKey: [...key, "vehicles", query], queryFn: ({ signal }) => api.list(query, signal) });
  const thumbnail = (entry: Vehicle) => <span className="automotive-thumbnail" aria-hidden="true">
    <ImageOff size={18} />
    {entry.coverId && <img className="inventory-thumb" src={api.photoUrl(entry.id, entry.coverId)} alt=""
      width={72} height={48} loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
  const columns: ColumnDef<Vehicle>[] = [
    { id: "vehicle", header: "Veículo", cell: ({ row: { original: entry } }) =>
      <div className="inventory-vehicle">{thumbnail(entry)}<div><Link className="stock-record" to={`${base}/${entry.id}`}>{vehicleName(entry)}</Link><small>{entry.stockCode}</small></div></div> },
    { id: "category", header: "Categoria", cell: ({ row }) => categories.data?.find(({ key }) => key === row.original.category)?.label ?? "—" },
    { id: "year", header: "Fab. / mod.", cell: ({ row: { original: v } }) => `${v.manufactureYear ?? "—"} / ${v.modelYear ?? "—"}` },
    { id: "mileage", header: "Km", cell: ({ row }) => row.original.mileage?.toLocaleString("pt-BR") ?? "—" },
    { id: "price", header: "Preço", cell: ({ row }) => <strong className="automotive-price">{formatPrice(row.original.price)}</strong> },
    { id: "status", header: "Situação", cell: ({ row }) => <Badges entry={row.original} /> },
    { id: "updated", header: "Atualizado", cell: ({ row }) => date(row.original.updatedAt) },
    { id: "actions", header: "Ações", cell: ({ row: { original: v } }) =>
      <div className="stock-actions">
        <Link className="button primary" to={`${base}/${v.id}`} aria-label={`Abrir ficha de ${vehicleName(v)}`}>Abrir ficha</Link>
        {allowed("vehicles.update") && !v.archivedAt && <Link className="button" to={`${base}/${v.id}/edit`} aria-label={`Editar ${vehicleName(v)}`}>Editar</Link>}
        {allowed("vehicles.create") && <Link className="button" to={`${base}/${v.id}/duplicate`} aria-label={`Duplicar ${vehicleName(v)}`}>Duplicar</Link>}
      </div> },

  ];
  const table = useReactTable({ columns, data: results.data?.items ?? [], getCoreRowModel: getCoreRowModel(), manualPagination: true, manualSorting: true });
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const data = new FormData(event.currentTarget);
      const next = new URLSearchParams();
      for (const [name, value] of data) {
        if (typeof value !== "string" || !value.trim()) continue;
        next.set(name, name === "minPrice" || name === "maxPrice" ? String(parsePrice(value)) : value.trim());
      }
      if (next.has("minPrice") && next.has("maxPrice") && Number(next.get("minPrice")) > Number(next.get("maxPrice"))) {
        throw Error("O preço mínimo deve ser menor ou igual ao máximo.");
      }
      setFilterError("");
      setParams(next);
    } catch (error) { setFilterError(error instanceof Error ? error.message : "Filtros inválidos."); }
  }
  const active = keys.some((name) => !["page", "pageSize", "sort"].includes(name) && params.has(name));
  return <div className="stock-page inventory-reference">
    <PageHeading title="Estoque de veículos" description="Consulte e gerencie o estoque da organização ativa."
      actions={allowed("vehicles.create") && <Link className="button primary" to={base + "/new"}><Plus size={18} /> Novo veículo</Link>} />
    {allowed("editorial.manage")&&<Discovery/>}
    <InventoryFilters query={query} apply={apply} categories={categories.data ?? []}
      reset={() => { setFilterError(""); if (params.size) setParams({}); }} />
    {filterError && <div className="error" role="alert">{filterError}</div>}
    {results.isPending && <Loading>Carregando estoque…</Loading>}
    {results.isError && <Problem error={results.error} retry={() => void results.refetch()} />}
    {results.data && !results.data.items.length && <section className="stock-empty" role="status">
      <h2>{active ? "Nenhum veículo para estes filtros" : "Nenhum veículo nesta página"}</h2>
      <p>{active ? "Ajuste a busca ou limpe os filtros." : "Os veículos cadastrados nesta organização aparecem aqui."}</p>
    </section>}
    {results.data && results.data.items.length > 0 && <>
      <div className="stock-table-wrap"><table className="stock-table">
        <caption className="sr-only">Veículos do estoque</caption>
        <thead>{table.getHeaderGroups().map((group) => <tr key={group.id}>{group.headers.map((h) =>
          <th scope="col" key={h.id}>{flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}</thead>
        <tbody>{table.getRowModel().rows.map((row) => <tr key={row.original.id}>{row.getVisibleCells().map((cell) =>
          <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody>
      </table></div>
      <ul className="stock-cards">{results.data.items.map((v) => <li key={v.id}>
        <div className="inventory-vehicle">{thumbnail(v)}<div><small>{v.stockCode}</small><Link className="stock-record" to={`${base}/${v.id}`}>{vehicleName(v)}</Link></div></div>
        <Badges entry={v} /><div className="stock-card-meta"><strong>{formatPrice(v.price)}</strong><span>{v.mileage?.toLocaleString("pt-BR") ?? "—"} km</span></div>
        <div className="stock-actions">
          <Link className="button primary" to={`${base}/${v.id}`}>Abrir ficha</Link>
          {allowed("vehicles.create") && <Link className="button" to={`${base}/${v.id}/duplicate`} aria-label={`Duplicar ${vehicleName(v)}`}>Duplicar</Link>}
        </div>
      </li>)}</ul>
    </>}
    {results.data && <div className="stock-footer"><small>{results.data.items.length} nesta página</small>
      <PageButtons page={results.data.page} hasMore={results.data.hasMore} setPage={(page) =>
        setParams((current) => { const next = new URLSearchParams(current); next.set("page", String(page)); return next; })} /></div>}
  </div>;
}

function InventoryFilters({ query, categories, apply, reset }: {
  query: Record<string, string>; categories: { key: string; label: string }[];
  apply: (event: FormEvent<HTMLFormElement>) => void; reset: () => void;
}) {
  const { allowed } = useInventory();
  const navigationType = useNavigationType();
  const [category, setCategory] = useState(query.category ?? "");
  const [draft, setDraft] = useState(() => filterValues(query));
  const [brand, setBrand] = useState<Pick<Entry, "id" | "name"> | null>(choice(query.brandId, "Marca selecionada"));
  const [model, setModel] = useState<Pick<Entry, "id" | "name"> | null>(choice(query.modelId, "Modelo selecionado"));
  useEffect(() => {
    if (navigationType !== "POP") return;
    setDraft(filterValues(query));
    setCategory(query.category ?? "");
    setBrand((current) => current?.id === query.brandId ? current : choice(query.brandId, "Marca selecionada"));
    setModel((current) => current?.id === query.modelId ? current : choice(query.modelId, "Modelo selecionado"));
  }, [query, navigationType]);
  const update = (name: string, value: string) => setDraft((current) => ({ ...current, [name]: value }));
  const select = (name: string, label: string, options: Record<string, string>, all = "Todas") => <div className="field"><label htmlFor={`filter-${name}`}>{label}</label>
    <select id={`filter-${name}`} name={name} value={draft[name] ?? ""} onChange={(event) => update(name, event.target.value)}><option value="">{all}</option>
      {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>;
  const price = (name: string, label: string) => <label className="field">{label}<input className="input" name={name}
    inputMode="decimal" value={draft[name] ?? ""} onChange={(event) => update(name, event.target.value)} /></label>;
  return <form className="stock-filters" onSubmit={apply}>
    <div className="stock-filter-top">
      <label className="field">Buscar veículo<input name="search" className="input" maxLength={100} value={draft.search ?? ""} onChange={(event) => update("search", event.target.value)} placeholder="Marca, modelo ou código" /></label>
      {select("sort", "Ordenar por", { "price-asc": "Menor preço", "price-desc": "Maior preço", availability: "Disponibilidade" }, "Mais recentes")}
      <div className="field"><label htmlFor="filter-pageSize">Por página</label><select id="filter-pageSize" name="pageSize" value={draft.pageSize} onChange={(event) => update("pageSize", event.target.value)}>{[10, 20, 50, 100].map((n) => <option key={n}>{n}</option>)}</select></div>
      <Button className="primary" type="submit"><Search size={16} /> Aplicar</Button>
    </div>
    <details open={Boolean(query.category || query.status || query.publication || query.brandId || query.minPrice || query.maxPrice || query.archived)}>
      <summary>Mais filtros</summary><div className="stock-filter-grid">
        <div className="field"><label htmlFor="filter-category">Categoria</label><select id="filter-category" name="category" value={category} onChange={(e) => { setCategory(e.target.value); setBrand(null); setModel(null); }}>
          <option value="">Todas</option>{categories.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}</select></div>
        {select("status", "Situação comercial", statuses)}{select("publication", "Publicação", publications)}
        {select("archived", "Arquivo", { true: "Arquivados", false: "Ativos" }, "Todos")}
        {price("minPrice", "Preço mínimo (R$)")}{price("maxPrice", "Preço máximo (R$)")}
        {allowed("catalog.read") && <>
          <input type="hidden" name="brandId" value={brand?.id ?? ""} /><input type="hidden" name="modelId" value={model?.id ?? ""} />
          <Picker key={category} kind="brands" label="Marca" value={brand?.id ?? ""} selection={brand ?? undefined} category={category} active={false}
            onChange={(entry) => { setBrand(entry); setModel(null); }} />
          <Picker key={`${category}/${brand?.id}`} kind="models" label="Modelo" category={category} brandId={brand?.id}
            value={model?.id ?? ""} selection={model ?? undefined} disabled={!brand} active={false} onChange={setModel} />
        </>}
      </div></details>
    <Button onClick={() => {
      setDraft(filterValues({})); setCategory(""); setBrand(null); setModel(null); reset();
    }}>Limpar filtros</Button>
  </form>;
}


function choice(id: string | undefined, name: string) {
  return id ? { id, name } : null;
}

function filterValues(query: Record<string, string>): Record<string, string> {
  return {
    ...query, pageSize: query.pageSize || "20",
    ...Object.fromEntries(["minPrice", "maxPrice"].map((name) => [name, /^\d+$/.test(query[name] ?? "") &&
      Number.isSafeInteger(Number(query[name])) ? formatPrice(Number(query[name]), false) : ""])),
  };
}
