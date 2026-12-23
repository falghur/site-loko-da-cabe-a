import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {Pipeline} from "./pipeline";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button, Loading, PageHeading } from "../../../components/ui";
import { useInventory } from "./context";
import { date } from "./format";
import { PageButtons, Problem } from "./ui";
import type { LeadStatus } from "./api";

const statuses: Record<LeadStatus, string> = { new: "Novo", in_progress: "Em atendimento", completed: "Concluído", archived: "Arquivado" };
function vehicleName(snapshot: { brand: string | null; model: string | null; version: string | null; manufactureYear: number | null; modelYear: number | null } | null) {
  if (!snapshot) return "Contato geral";
  const year = snapshot.manufactureYear ? `${snapshot.manufactureYear}/${snapshot.modelYear ?? "—"}` : snapshot.modelYear;
  return [snapshot.brand, snapshot.model, snapshot.version, year].filter(Boolean).join(" ");
}
function whatsapp(phone: string) {
  return `https://wa.me/${phone.replace("+", "")}?text=${encodeURIComponent("Olá! Estou retornando sua solicitação de contato.")}`;
}

export function LeadsPage() {
  const { api, key, allowed } = useInventory();
  const [url] = useSearchParams();
  const arrival = url.get("chegada");
  const upcomingArrivalId = arrival && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(arrival) ? arrival : undefined;
  const [filters, setFilters] = useState({ search: "", status: "", vehicleId: "", page: 1 });
  const vehicles = useQuery({ queryKey: [...key, "lead-vehicles"], queryFn: ({ signal }) => api.leadVehicles(signal), enabled: allowed("leads.read") });
  const params = { search: filters.search, status: filters.status, vehicleId: upcomingArrivalId ? undefined : filters.vehicleId, upcomingArrivalId, page: filters.page, pageSize: 20 };
  const result = useQuery({ queryKey: [...key, "leads", params], queryFn: ({ signal }) => api.leads(params, signal), enabled: allowed("leads.read") });
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    setFilters({ search: String(data.get("search") ?? "").trim(), status: String(data.get("status") ?? ""), vehicleId: String(data.get("vehicleId") ?? ""), page: 1 });
  }
  const records = result.data?.items ?? [];
  return <div className="stock-page">
    <PageHeading title="Interessados" description={upcomingArrivalId ? "Solicitações associadas ao anúncio de chegada selecionado." : "Solicitações de contato da organização ativa."}
      actions={upcomingArrivalId && <Link className="button" to="/automotive/arrivals">Voltar às próximas chegadas</Link>} />
    {allowed("deals.manage")&&<Pipeline/>}
    <form className="stock-filters stock-filter-top" onSubmit={filter}>
      <label className="field">Buscar por nome ou contato<input className="input" name="search" defaultValue={filters.search} maxLength={120} /></label>
      <label className="field">Situação<select name="status" defaultValue={filters.status}><option value="">Todas</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {!upcomingArrivalId && <label className="field">Veículo<select name="vehicleId" defaultValue={filters.vehicleId}><option value="">Todos</option>{vehicles.data?.map(({ id, snapshot }) => <option value={id} key={id}>{vehicleName(snapshot)}</option>)}</select></label>}
      <Button type="submit" className="primary">Filtrar</Button>
    </form>
    {vehicles.isError && <Problem error={vehicles.error} retry={() => void vehicles.refetch()} />}
    {result.isPending && <Loading>Carregando interessados…</Loading>}
    {result.isError && <Problem error={result.error} retry={() => void result.refetch()} />}
    {result.data && !records.length && <section className="stock-empty" role="status"><h2>Nenhuma solicitação encontrada</h2><p>Novos contatos enviados pelo site aparecerão aqui.</p></section>}
    {result.data && records.length > 0 && <>
      <div className="stock-table-wrap"><table className="stock-table"><caption className="sr-only">Interessados recebidos</caption>
        <thead><tr><th scope="col">Pessoa</th><th scope="col">Veículo</th><th scope="col">Situação</th><th scope="col">Recebido</th><th scope="col">Ações</th></tr></thead>
        <tbody>{records.map((lead) => <tr key={lead.id}><td><Link className="stock-record" to={`/automotive/leads/${lead.id}`}>{lead.name}</Link><small>{lead.phone}{lead.email ? ` · ${lead.email}` : ""}</small></td>
          <td>{lead.arrivalTitle ? `Em breve: ${lead.arrivalTitle}` : vehicleName(lead.vehicleSnapshot)}</td><td><span className="stock-badge">{statuses[lead.status]}</span></td><td>{date(lead.createdAt)}</td><td><a className="button" href={whatsapp(lead.phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a></td></tr>)}</tbody>
      </table></div>
      <ul className="stock-cards">{records.map((lead) => <li key={lead.id}><div><Link className="stock-record" to={`/automotive/leads/${lead.id}`}>{lead.name}</Link><small>{lead.phone}{lead.email ? ` · ${lead.email}` : ""}</small></div>
        <span className="stock-badge">{statuses[lead.status]}</span><span>{lead.arrivalTitle ? `Em breve: ${lead.arrivalTitle}` : vehicleName(lead.vehicleSnapshot)}</span><small>{date(lead.createdAt)}</small><a className="button" href={whatsapp(lead.phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>)}</ul>
      <p role="status">{result.data.total} solicitações</p>
      <PageButtons page={filters.page} hasMore={result.data.hasMore} setPage={(page) => setFilters({ ...filters, page })} />
    </>}
  </div>;
}

export function LeadDetailPage() {
  const { id = "" } = useParams();
  const { api, key, allowed, setDirty, invalidate } = useInventory();
  const canRead = allowed("leads.read"); const manage = allowed("leads.manage");
  const query = useQuery({ queryKey: [...key, "lead", id], queryFn: ({ signal }) => api.lead(id, signal), enabled: canRead && /^[0-9a-f-]{36}$/i.test(id) });
  const [status, setStatus] = useState<LeadStatus>("new"); const [observations, setObservations] = useState(""); const [notice, setNotice] = useState("");
  useEffect(() => { if (query.data) { setStatus(query.data.status); setObservations(query.data.internalObservations ?? ""); setDirty(false); } }, [query.data, setDirty]);
  const mutation = useMutation({ mutationFn: () => api.updateLead(id, { revision: query.data!.revision, status, internalObservations: observations }),
    onSuccess: async () => { setDirty(false); setNotice("Solicitação atualizada."); await invalidate(); } });
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (manage && query.data && !mutation.isPending) mutation.mutate(); }
  if (query.isPending) return <div className="stock-page"><Loading>Carregando solicitação…</Loading></div>;
  if (query.isError) return <div className="stock-page"><Problem error={query.error} retry={() => void query.refetch()} /></div>;
  if (!query.data) return null;
  const lead = query.data; const vehicle = lead.arrivalTitle ? `Em breve: ${lead.arrivalTitle}` : vehicleName(lead.vehicleSnapshot);
  return <div className="stock-page">
    <header className="stock-header"><div><h1>{lead.name}</h1><p>Solicitação recebida em {date(lead.createdAt)} · revisão {lead.revision}</p></div><Link className="button" to="/automotive/leads">Voltar aos interessados</Link></header>
    <section className="stock-section"><h2>Contato</h2><dl className="stock-facts"><div><dt>WhatsApp / telefone</dt><dd>{lead.phone}</dd></div>
      {lead.email && <div><dt>E-mail</dt><dd><a href={`mailto:${lead.email}`}>{lead.email}</a></dd></div>}
      <div><dt>Referência</dt><dd>{vehicle}</dd></div>{lead.vehicleSnapshot?.status && <div><dt>Situação ao enviar</dt><dd>{lead.vehicleSnapshot.status === "sold" ? "Vendido" : lead.vehicleSnapshot.status === "reserved" ? "Reservado" : "Disponível"}</dd></div>}
      {lead.message && <div className="stock-wide"><dt>Mensagem</dt><dd className="stock-description">{lead.message}</dd></div>}</dl>
      <a className="button" href={whatsapp(lead.phone)} target="_blank" rel="noopener noreferrer">Conversar pelo WhatsApp</a>
    </section>
    {allowed("deals.manage")&&<Pipeline key={id} lead={lead}/>}
    <section className="stock-section"><h2>Atendimento interno</h2><form className="stock-form" onSubmit={submit} onChange={() => { if (manage) setDirty(true); }}>
      <label className="field">Situação<select className="input" value={status} disabled={!manage} onChange={(event) => { setStatus(event.target.value as LeadStatus); setDirty(true); }}>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="field">Observações internas<textarea className="input" value={observations} maxLength={4000} rows={5} disabled={!manage} onChange={(event) => { setObservations(event.target.value); setDirty(true); }} /></label>
      {notice && <p role="status">{notice}</p>}{mutation.isError && <Problem error={mutation.error} retry={() => void query.refetch()} />}
      {manage && <Button type="submit" className="primary" disabled={mutation.isPending}>{mutation.isPending ? "Salvando…" : "Salvar atendimento"}</Button>}
    </form>
    {lead.events.length > 0 && <ul className="stock-history">{lead.events.map((event) => <li key={event.id}><strong>{event.event === "submitted" ? "Solicitação recebida" : event.event === "status_changed" ? "Situação atualizada" : "Observações atualizadas"}</strong><time>{date(event.createdAt)}</time></li>)}</ul>}
    </section>
  </div>;
}
