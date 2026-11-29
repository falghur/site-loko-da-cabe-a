import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "../../../components/ui";
import { ApiError } from "../../../lib/auth-api";
import { publications, statuses, type Catalog, type Entry, type Vehicle } from "./api";
import { useInventory } from "./context";

export function message(error: unknown) {
  if (!(error instanceof ApiError)) return "Não foi possível concluir a solicitação. Tente novamente.";
  if (error.status === 401) return "Sua sessão expirou.";
  if (error.status === 403) return "Seu vínculo não permite esta operação.";
  if (error.status === 404) return "Registro não encontrado nesta organização.";
  return error.message;
}

export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="error" role="alert"><span>{message(error)}</span>
    {retry && <Button onClick={retry}>Tentar novamente</Button>}</div>;
}

export { Modal } from "../../../components/modal";

export function Badges({ entry }: { entry: Vehicle }) {
  return <div className="stock-badges">
    <span className="stock-badge" data-status={entry.status}>{statuses[entry.status]}</span>
    <span className="stock-badge">{entry.archivedAt ? "Arquivado" : publications[entry.publication]}</span>
  </div>;
}

export function PageButtons({ page, hasMore, setPage }: { page: number; hasMore: boolean; setPage: (page: number) => void }) {
  return <nav aria-label="Paginação" className="stock-pagination">
    <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
    <span>Página {page}</span>
    <Button disabled={!hasMore} onClick={() => setPage(page + 1)}>Próxima</Button>
  </nav>;
}

export function Picker({ kind, label, value, selection, category, brandId, onChange, disabled, active = true }: {
  kind: Catalog; label: string; value: string; selection?: { id: string; name: string };
  category?: string; brandId?: string; onChange: (entry: Entry | null) => void; disabled?: boolean; active?: boolean;
}) {
  const { api, key, allowed } = useInventory();
  const [search, setSearch] = useState("");
  const [index, setIndex] = useState(1);
  const id = useId();
  const params = { search: search.trim(), page: index, pageSize: 20, category, brandId, active: active ? "true" : undefined };
  const options = useQuery({
    queryKey: [...key, "catalog", kind, params],
    queryFn: ({ signal }) => api.catalog(kind, params, signal),
    enabled: !disabled && allowed("catalog.read"),
  });
  const items = options.data?.items ?? [];
  const retained = value && !items.some((entry) => entry.id === value);
  return <div className="field stock-picker">
    <label htmlFor={id}>{label}</label>
    <input className="input" aria-label={`Buscar ${label.toLowerCase()}`} placeholder={kind === "brands" ? "Digite o nome da marca" : kind === "models" ? "Digite o nome do modelo" : "Digite o nome do equipamento"}
      maxLength={100} value={search}
      disabled={disabled || !allowed("catalog.read")} onChange={(event) => { setIndex(1); setSearch(event.target.value); }} />
    <select id={id} value={value} disabled={disabled || !allowed("catalog.read")} onChange={(event) =>
      onChange(items.find((entry) => entry.id === event.target.value) ?? null)}>
      <option value="">Selecione</option>
      {retained && <option value={value}>{selection?.name ?? "Seleção atual"}</option>}
      {items.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}{!entry.active ? " (inativo)" : ""}</option>)}
    </select>
    {!disabled && options.isPending && allowed("catalog.read") && <small role="status">Carregando opções…</small>}
    {options.isError && <Problem error={options.error} retry={() => void options.refetch()} />}
    {options.isSuccess && !items.length && <small role="status">Nenhuma opção encontrada.</small>}
    {(index > 1 || options.data?.hasMore) && <PageButtons page={index} hasMore={!!options.data?.hasMore} setPage={setIndex} />}
  </div>;
}
