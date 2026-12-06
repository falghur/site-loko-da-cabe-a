import { RadarWhatsApp, deliveryLabels } from "./radar-whatsapp";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { adminRequest } from "../../../lib/auth-api";
import { Button, Loading } from "../../../components/ui";
import { useInventory } from "./context";
import { fuels, transmissions } from "./api";
import { date, formatPrice } from "./format";
import { PageButtons, Problem } from "./ui";

const states = {
  pending_verification: "Aguardando verificação", active: "Ativo", paused: "Pausado",
  fulfilled: "Atendido", expired: "Expirado", cancelled: "Cancelado",
};
const state = z.enum(statesKeys());
function statesKeys() { return Object.keys(states) as [keyof typeof states, ...(keyof typeof states)[]]; }
const match = z.object({ id: z.uuid(), kind: z.enum(["EXACT", "SIMILAR"]), reasons: z.array(z.string()), stockCode: z.string() });
const interest = z.object({
  id: z.uuid(), name: z.string().nullable(), phone: z.string().nullable(), criteria: z.record(z.string(), z.union([z.string(), z.number()])),
  preferences: z.string().nullable(), allowSimilar: z.boolean(), consentVersion: z.string(), consentSource: z.string(),
  consentedAt: z.string(), verifiedAt: z.string().nullable(), createdAt: z.string(), expiresAt: z.string().nullable(),
  state, canContact: z.boolean(), matches: z.array(match),
});
const response = z.object({
  summary: z.object({ active: z.number(), pending: z.number(), contacts: z.number(), exact: z.number(), similar: z.number() }),
  demand: z.array(z.object({ group: z.string(), label: z.string(), count: z.number() })),
  items: z.array(interest), hasNext: z.boolean(),
  outbox: z.array(z.object({ interestId: z.uuid(), vehicleId: z.uuid(), createdAt: z.string(),
    state: z.string(), failureCode: z.string().nullable() })),
});
const criterionLabels: Record<string, string> = {
  category: "Tipo", brand: "Marca", model: "Modelo", version: "Versão", minYear: "Ano mínimo", maxYear: "Ano máximo",
  minPrice: "Preço mínimo", maxPrice: "Preço máximo", maxMileage: "Quilometragem máxima", transmission: "Câmbio",
  fuel: "Combustível", bodyType: "Carroceria",
};
const summaryLabels = { active: "Ativos verificados", pending: "Aguardando verificação", contacts: "Contatos distintos", exact: "Exatas", similar: "Similares" };
const actions = { paused: "Pausar", fulfilled: "Marcar como atendido", expired: "Marcar como expirado", cancelled: "Cancelar", opt_out: "Bloquear avisos para este contato" };
function criterionValue(key: string, value: string | number) {
  if ((key === "minPrice" || key === "maxPrice") && typeof value === "number") return formatPrice(value);
  if (key === "transmission") return transmissions[value as keyof typeof transmissions] ?? value;
  if (key === "fuel") return fuels[value as keyof typeof fuels] ?? value;
  if (key === "category") return ({ car: "Carro", motorcycle: "Moto", other: "Outro" })[String(value)] ?? value;
  return value;
}
function demandLabel(group: string, label: string) {
  if (group !== "Preço") return label;
  const [min, max] = label.split(":");
  return [min && "De " + formatPrice(Number(min)), max && "Até " + formatPrice(Number(max))].filter(Boolean).join(" ");
}

const sections = {
  overview: "Visão operacional",
  interests: "Interesses",
  notifications: "Fila de notificações",
  whatsapp: "WhatsApp",
} as const;

export function RadarPage() {
  const { key, organization, user, allowed, invalidate } = useInventory();
  const [params] = useSearchParams();
  const requested = params.get("section");
  const section = requested && Object.hasOwn(sections, requested) ? requested : "overview";
  const [filters, setFilters] = useState({ search: "", state: "", page: 1 });
  const root = "/admin/automotive/" + organization.id + "/radar";
  const result = useQuery({
    queryKey: [...key, "radar", filters],
    enabled: section !== "whatsapp",
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams({ ...filters, page: String(filters.page) });
      return response.parse(await (await adminRequest(root + "?" + query, { signal })).json());
    },
  });
  const change = useMutation({
    mutationFn: async ({ id, state }: { id: string; state: keyof typeof actions }) => {
      await adminRequest(root + "/" + id, { method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ state }) });
    },
    onSuccess: invalidate,
  });
  const approve = useMutation({
    mutationFn: async ({ interestId, vehicleId }: { interestId: string; vehicleId: string }) => adminRequest(root + "/whatsapp/approve", {
      method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
      body: JSON.stringify({ interestId, vehicleId }),
    }),
    onSuccess: invalidate,
  });
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setFilters({ search: String(data.get("search") ?? "").trim(), state: String(data.get("state") ?? ""), page: 1 });
  }
  const demand = result.data?.demand ?? [];
  return <main className="stock-page automotive-radar">
    <header className="stock-header"><h1>Radar de demanda</h1></header>
    <nav className="automotive-sections" aria-label="Áreas do Radar">
      {Object.entries(sections).map(([value, label]) => <Link key={value}
        to={value === "overview" ? "." : "?section=" + value} aria-current={section === value ? "page" : undefined}>{label}</Link>)}
    </nav>
    {section === "whatsapp" && <RadarWhatsApp />}
    {section === "interests" && <form className="stock-filters automotive-radar-filters" onSubmit={filter}>
      <label className="field">Buscar por contato, marca ou modelo<input className="input" name="search" maxLength={120} defaultValue={filters.search} /></label>
      <label className="field">Situação<select name="state" defaultValue={filters.state}><option value="">Todas</option>
        {Object.entries(states).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      <Button type="submit" className="primary">Filtrar</Button>
    </form>}
    {section !== "whatsapp" && result.isPending && <Loading>Carregando radar…</Loading>}
    {section !== "whatsapp" && result.isError && <Problem error={result.error} retry={() => void result.refetch()} />}
    {change.isError && <p role="alert">Não foi possível atualizar este interesse.</p>}
    {result.data && <>
      {section === "overview" && <section className="stock-section"><h2>Indicadores</h2>
        <dl className="automotive-metrics">{Object.entries(result.data.summary).map(([name, count]) => <div key={name}><dt>{summaryLabels[name as keyof typeof summaryLabels]}</dt><dd>{count}</dd></div>)}</dl>
        <h3>Mais procurados</h3>
        {demand.length ? <div className="automotive-field-grid">
          {["Marca", "Modelo", "Preço"].map(group => {
            const items = demand.filter(item => item.group === group);
            return <section className="automotive-interest" key={group}>
              <h4>{group}</h4>
              {items.length ? <ul>{items.map(({ label, count }) =>
                <li key={label}>{demandLabel(group, label)} · {count}</li>)}</ul> : <p>Sem dados nesta categoria.</p>}
            </section>;
          })}
        </div> : <p>Sem buscas registradas.</p>}
      </section>}
      {section === "interests" && <section className="stock-section"><h2>Interesses</h2>
        {!result.data.items.length && <p>Nenhum interesse encontrado.</p>}
        {result.data.items.map(item => <details className="automotive-interest" key={item.id}>
          <summary><strong>{item.name ?? "Cadastro anonimizado"}</strong>
            <span className="stock-badge" data-status={item.state === "active" ? "available" : undefined}>{states[item.state]}</span>
            <span>{item.matches.length} correspondências</span></summary>
          <p>WhatsApp {item.phone ?? "—"} · Verificação {date(item.verifiedAt)}</p>
          <p>Cadastro {date(item.createdAt)} · Expiração {date(item.expiresAt)}</p>
          <p>Consentimento {date(item.consentedAt)} · {item.consentVersion} · {item.consentSource}</p>
          <p>{item.allowSimilar ? "Aceita semelhantes" : "Apenas correspondências exatas"}</p>
          <dl className="automotive-metrics">{Object.entries(item.criteria).map(([key, value]) => <div key={key}><dt>{criterionLabels[key] ?? key}</dt><dd>{criterionValue(key, value)}</dd></div>)}</dl>
          {item.preferences && <p>Preferências adicionais: {item.preferences}</p>}
          <h3>Correspondências</h3>
          {!item.matches.length && <p>Nenhuma correspondência registrada.</p>}
          <ul className="automotive-queue">{item.matches.map(vehicle => <li key={vehicle.id}>
            {allowed("vehicles.read") ? <Link to={"/automotive/vehicles/" + vehicle.id}>{vehicle.stockCode}</Link> : vehicle.stockCode}
            <span className="stock-badge">{vehicle.kind === "EXACT" ? "Exata" : "Similar"}</span> {vehicle.reasons.join(", ")}
          </li>)}</ul>
          {allowed("leads.manage") && item.canContact && item.phone && /^\+55\d{10,11}$/.test(item.phone) &&
            <a target="_blank" rel="noopener noreferrer" href={"https://wa.me/" + item.phone.slice(1) +
              "?text=" + encodeURIComponent("Olá! Estou retornando seu interesse no Radar de Veículos.")}>Abrir WhatsApp</a>}
          {allowed("leads.manage") && ["pending_verification", "active", "paused"].includes(item.state) && <div className="stock-actions">
            {Object.entries(actions).filter(([next]) => next !== item.state).map(([next, title]) =>
              <Button key={next} disabled={change.isPending} onClick={() => change.mutate({ id: item.id, state: next as keyof typeof actions })}>{title}</Button>)}
          </div>}
        </details>)}
        <PageButtons page={filters.page} hasMore={result.data.hasNext} setPage={page => setFilters({ ...filters, page })} />
      </section>}
      {section === "notifications" && <section className="stock-section"><h2>Fila de notificações</h2>
        {approve.isError && <p role="alert">Não foi possível aprovar o envio.</p>}
        {!result.data.outbox.length && <p>Nenhuma notificação registrada.</p>}
        <ul className="automotive-queue">{result.data.outbox.map(job => <li key={job.interestId + job.vehicleId}>{date(job.createdAt)} <span className="stock-badge">{deliveryLabels[job.state] ?? job.state}</span>
          {job.failureCode && <span>Motivo registrado: {job.failureCode}</span>}
          {job.state === "pending_approval" && allowed("leads.manage") && <Button disabled={approve.isPending} onClick={() => approve.mutate(job)}>Aprovar envio</Button>}
          {allowed("vehicles.read") && <> · <Link to={"/automotive/vehicles/" + job.vehicleId}>Abrir veículo</Link></>}
        </li>)}</ul>
      </section>}
    </>}
  </main>;
}
