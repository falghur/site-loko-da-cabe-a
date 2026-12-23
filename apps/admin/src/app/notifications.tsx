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

export function SchoolPending({org,userId}:{org:Organization;userId:string}){
 const root="/admin/martial-arts/"+org.id;
 const q=useQuery({queryKey:["admin-notifications",userId,org.id],staleTime:30000,
  queryFn:async({signal})=>feed.parse(await(await adminRequest(root+"/dashboard/notifications",{signal})).json())});
 const stock=useQuery({queryKey:["school",userId,org.id,"attention-stock"],enabled:org.permissions.includes("martial_arts.store.inventory.read"),
  queryFn:async({signal})=>z.object({lowStock:z.number(),outOfStock:z.number()}).parse(await(await adminRequest(root+"/store/inventory/summary",{signal})).json())});
 const canMonitor=org.permissions.includes("martial_arts.graduation.manage")&&org.permissions.includes("martial_arts.exams.read")&&
  (org.permissions.includes("martial_arts.content.manage")||org.permissions.includes("martial_arts.training.assigned.manage"));
 const monitor=useQuery({queryKey:["exam-notices",userId,org.id],enabled:canMonitor,gcTime:0,retry:false,
  queryFn:async({signal})=>z.object({met:z.number(),unknown:z.number()}).parse(await(await adminRequest(root+"/curricula/assessment/attention",{signal})).json())});
 const missing=stock.data?.outOfStock??0,low=stock.data?.lowStock??0;
 if(!monitor.data?.met&&!monitor.data?.unknown&&!q.data?.length&&!missing&&!low&&!q.isError&&!stock.isError)return null;
 return <section className="school-panel"><h2>Pendências da escola</h2>
 {(q.isError||stock.isError)&&<p role="alert">Algumas pendências não puderam ser consultadas.</p>}
 <div className="stock-actions">{q.data?.map(item=><Link key={item.source} className="button" to={destinations[item.source][1]}>{destinations[item.source][0]} · {item.total}</Link>)}
 {!!monitor.data?.met&&<Link className="button" to="/martial-arts/curricula?aba=exames&criterios=met">Critérios objetivos cumpridos · {monitor.data.met}</Link>}
 {!!monitor.data?.unknown&&<Link className="button" to="/martial-arts/curricula?aba=exames&criterios=unknown">Conferir dados para exames · {monitor.data.unknown}</Link>}
 {(missing>0||low>0)&&<Link className="button" to="/martial-arts/store/inventory">Estoque baixo · {low} · Indisponíveis · {missing}</Link>}</div>
 </section>
}
