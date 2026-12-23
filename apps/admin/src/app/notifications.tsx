import { Bell, BellRing, ChevronRight, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Modal } from "../components/modal";
import { Button } from "../components/ui";
import { adminRequest, type Organization } from "../lib/auth-api";

const destinations = {
  registrations: ["Cadastros de alunos", "/martial-arts/students/registrations?pendentes=1"],
  inquiries: ["Solicitações de aula experimental", "/martial-arts/inquiries"],
  contracts: ["Solicitações de contrato", "/martial-arts/portal-access?aba=requests"],
  orders: ["Novos pedidos da loja", "/martial-arts/store/orders"],
  events: ["Inscrições em eventos", "/martial-arts/events?aba=registrations"],
  tasks: ["Acompanhamentos comerciais", "/automotive/leads?agenda=1"],
  leads: ["Novos interessados", "/automotive/leads"],
  visits: ["Solicitações de visita", "/automotive/visits"],
  radar: ["Interesses ativos no radar", "/automotive/radar?section=interests"],
} as const;

const feed = z.array(z.object({
  source: z.enum(Object.keys(destinations) as (keyof typeof destinations)[]),
  total: z.number().int().positive(),
  latest: z.coerce.date(),
}));
type Entry = z.infer<typeof feed>[number];
const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export function Notifications({ org, userId }: { org: Organization; userId: string }) {
  const [open, setOpen] = useState(false);
  const key = "admin-seen:" + userId + ":" + org.id;
  const [seen, setSeen] = useState(() => {
    try { return z.record(z.string(), z.number()).parse(JSON.parse(localStorage.getItem(key) ?? "{}")); }
    catch { return {}; }
  });
  const [volatile, setVolatile] = useState(false);
  const endpoint = org.kind === "automotive" ? "/admin/automotive/" + org.id : "/admin/martial-arts/" + org.id + "/dashboard";
  const query = useQuery({
    queryKey: ["admin-notifications", userId, org.id],
    queryFn: async ({ signal }) => feed.parse(await (await adminRequest(endpoint + "/notifications", { signal })).json()),
    refetchInterval: 60000, retry: 1,
  });
  const entries = query.isError ? [] : query.data ?? [];
  const unread = (entry: Entry) => entry.latest.getTime() > (seen[entry.source] ?? 0);
  const count = entries.filter(unread).length;
  function markRead(items: Entry[]) {
    const next = { ...seen };
    for (const item of items) next[item.source] = Math.max(next[item.source] ?? 0, item.latest.getTime());
    setSeen(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { setVolatile(true); }
  }
  return <>
    <Button className="icon-button notification-trigger" aria-label="Notificações" aria-haspopup="dialog"
      onClick={() => { setOpen(true); void query.refetch(); }}>
      <Bell size={19} />
      {count > 0 && <span aria-hidden="true">{count}</span>}
    </Button>
    <span className="sr-only" aria-live="polite">{count ? count + " categorias com novidades" : ""}</span>
    {open && <Modal drawer title="Notificações" close={() => setOpen(false)}>
      <div className="notification-body">
        <div className="notification-tools">
          <p>Pendências de {org.name}</p>
          <Button className="icon-button" aria-label="Atualizar notificações" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={16}/></Button>
        </div>
        {query.isPending ? <p role="status">Consultando pendências…</p> : query.isError ?
          <p role="alert">Não foi possível atualizar as notificações.</p> : !entries.length ?
          <p className="school-empty-state">Nenhuma pendência no momento.</p> : null}
        {count > 0 && <Button onClick={() => markRead(entries)}>Marcar todas como lidas</Button>}
        {volatile && <p role="status">A leitura será lembrada apenas nesta sessão.</p>}
        <ul>{entries.map(item => {
          const [label, url] = destinations[item.source];
          return <li key={item.source}>
            <Link to={url} className="notification-row" data-unread={unread(item)}
              onClick={() => { markRead([item]); setOpen(false); }}>
              {unread(item) ? <BellRing size={18} aria-label="Nova" /> : <Bell size={18} aria-hidden="true" />}
              <span><strong>{label}</strong><small>Mais recente em {date.format(item.latest)}</small></span>
              <b>{item.total}</b><ChevronRight size={16} aria-hidden="true"/>
            </Link>
          </li>;
        })}</ul>
        {entries.length > 0 && <small>O sino conta categorias com novidades. Marcar como lida neste navegador mantém a pendência até o atendimento.</small>}
      </div>
    </Modal>}
  </>;
}
