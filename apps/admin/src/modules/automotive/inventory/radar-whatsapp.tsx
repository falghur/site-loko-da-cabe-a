import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Loading } from "../../../components/ui";
import { Problem } from "./ui";
import type { FormEvent } from "react";
import { adminRequest } from "../../../lib/auth-api";
import { useInventory } from "./context";
import { formatPrice } from "./format";

const toggles = {
  enabled: "Habilitar entrega", emergency_stop: "Parada de emergência",
  exact_enabled: "Avisos de correspondência exata", similar_enabled: "Avisos de veículos semelhantes",
};
const limits = {
  daily_limit: ["Limite diário", 5, 1, 10000], monthly_limit: ["Limite mensal", 30, 1, 300000],
  budget_cents: ["Orçamento mensal estimado (R$)", 0, 0, 21474836.47],
  estimated_cost_cents: ["Custo estimado por mensagem (R$)", 0, 0, 21474836.47],
  cooldown_hours: ["Intervalo por destinatário (horas)", 72, 1, 8760],
  interest_days: ["Validade de novos interesses (dias)", 90, 1, 365],
} as const;
export const deliveryLabels: Record<string, string> = {
  pending_approval: "Aguardando aprovação", queued: "Na fila", dispatching: "Em processamento",
  accepted: "Aceita pela Meta", sent: "Enviada", delivered: "Entregue", read: "Lida", failed: "Falhou",
  suppressed: "Suprimida", ambiguous: "Resultado ambíguo", cancelled: "Cancelada",
  held_integration_disabled: "Retida por integração desativada",
};
type Settings = Record<keyof typeof toggles, boolean> & Record<keyof typeof limits, number> & { approval_mode: string };
type Dashboard = { configured: boolean; runtimeEnabled: boolean; settings: Settings | null;
  counts: { state: string; count: number }[]; usage: { daily: number; monthly: number; estimated: string } };

export function RadarWhatsApp() {
  const { key, organization, user, allowed, invalidate } = useInventory();
  const path = "/admin/automotive/" + organization.id + "/radar/whatsapp";
  const query = useQuery({
    queryKey: [...key, "radar-whatsapp"],
    queryFn: async ({ signal }): Promise<Dashboard> => (await adminRequest(path, { signal })).json(),
  });
  const save = useMutation({
    mutationFn: async (body: object) => adminRequest(path + "/settings", {
      method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
      body: JSON.stringify(body),
    }),
    onSuccess: invalidate,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate(Object.fromEntries([
      ["approval_mode", form.get("approval_mode")],
      ...Object.keys(toggles).map(name => [name, form.has(name)]),
      ...Object.keys(limits).map(name => [name, name.endsWith("_cents")
        ? Math.round(Number(form.get(name)) * 100) : Number(form.get(name))]),
    ]));
  }
  const data = query.data;
  return <section className="stock-section">
    <h2>WhatsApp</h2>
    {query.isPending && <Loading>Carregando configurações…</Loading>}
    {query.isError && <Problem error={query.error} retry={() => void query.refetch()} />}
    {data && <>
      <div className="stock-badges" aria-label="Estado da integração">
        <span className="stock-badge">{data.configured ? "Integração Meta configurada" : "Integração Meta indisponível"}</span>
        <span className="stock-badge">{data.runtimeEnabled ? "Envio permitido pelo servidor" : "Envio desligado no servidor"}</span>
        <span className="stock-badge">{data.settings?.emergency_stop !== false ? "Parada de emergência ativa" : "Parada de emergência inativa"}</span>
      </div>
      <dl className="automotive-metrics">
        <div><dt>Reservas hoje</dt><dd>{data.usage.daily}</dd></div>
        <div><dt>Reservas no mês</dt><dd>{data.usage.monthly}</dd></div>
        <div><dt>Custo estimado no mês</dt><dd>{formatPrice(Number(data.usage.estimated))}</dd></div>
      </dl>
      <h3>Histórico por estado</h3>
      <p>Aceitação pela Meta indica recebimento pelo provedor. A confirmação chega no estado Entregue.</p>
      {data.counts.length ? <ul className="automotive-queue">{data.counts.map(({ state, count }) =>
        <li key={state}><span className="stock-badge">{deliveryLabels[state] ?? state}</span> {count}</li>)}</ul>
        : <p>Nenhuma notificação registrada.</p>}
      {allowed("settings.manage") && <form className="stock-form" onSubmit={submit} key={JSON.stringify(data.settings)}>
        <fieldset className="automotive-fieldset">
          <legend>Entrega e aprovação</legend>
        {Object.entries(toggles).map(([name, label]) => <label key={name}>
          <input name={name} type="checkbox" defaultChecked={data.settings?.[name as keyof typeof toggles] ?? ["emergency_stop","exact_enabled"].includes(name)} /> {label}
        </label>)}
        <label className="field">Modo de aprovação <select name="approval_mode" defaultValue={data.settings?.approval_mode ?? "manual"}>
          <option value="manual">Manual</option><option value="automatic">Automático</option>
        </select></label>
        </fieldset>
        <fieldset className="automotive-fieldset">
          <legend>Cotas, custos e validade</legend>
          <div className="automotive-field-grid">
        {Object.entries(limits).map(([name, [label, initial, min, max]]) => {
          const cents = name.endsWith("_cents");
          const value = data.settings?.[name as keyof typeof limits] ?? initial;
          return <label className="field" key={name}>{label}<input required type="number" name={name} min={min} max={max}
            step={cents ? "0.01" : "1"} defaultValue={cents ? value / 100 : value} /></label>;
        })}
          </div>
        </fieldset>
        <div className="stock-actions"><Button type="submit" disabled={save.isPending}>Salvar controles de WhatsApp</Button></div>
        {save.isError && <p role="alert">Confira os limites e os valores antes de salvar.</p>}
        {save.isSuccess && <p role="status">Controles salvos.</p>}
      </form>}
    </>}
  </section>;
}
