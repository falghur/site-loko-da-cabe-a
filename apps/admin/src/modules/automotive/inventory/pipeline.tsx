import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Inspection,Negotiation} from "./negotiation";
import {Link} from "react-router-dom";
import {z} from "zod";
import {useInventory} from "./context";
import {adminRequest} from "../../../lib/auth-api";
import {choices,Log,RecordForm,useRecords,type Fields,type Revision} from "./records";

const stages=["Novo interessado","Primeiro contato","Em negociação","Visita agendada","Proposta apresentada","Encerrada sem venda","Venda concluída"];
const types:Record<string,string>={deal:"Negociação",sale:"Venda",offer:"Proposta",task:"Tarefa",trade:"Usado informado",review:"Avaliação"};
const profile=z.object({
 appointments:z.array(z.object({id:z.uuid(),time:z.string(),status:z.string(),linked:z.boolean()})),
 radar:z.array(z.object({id:z.uuid(),time:z.string(),category:z.string().nullable(),linked:z.boolean(),preferences:z.string().nullable()})),
 history:z.array(z.object({time:z.string(),kind:z.string(),revision:z.number(),status:z.string().nullable()})),
 time:z.string(),source:z.string(),possible:z.array(z.uuid()),visits:z.array(z.object({time:z.string(),status:z.string()}))});
export function Pipeline({lead}:{lead?:{id:string;vehicleId:string|null}}){
 const {key,organization,user,allowed,api}=useInventory();
 const path="/admin/automotive/"+organization.id;
 const [page,setPage]=useState(1),[tab,setTab]=useState(!lead&&new URLSearchParams(location.search).has("agenda")?"Agenda":"Funil"),[created,add]=useState(0);
 const deals=useRecords("deal",undefined,page,lead?.id);
 const tasks=useRecords("task",undefined,page);
 const team=useQuery({queryKey:[...key,"team"],queryFn:async({signal})=>z.array(z.object({id:z.uuid(),name:z.string()})).parse(await(await adminRequest(path+"/team",{signal})).json())});
 const details=useQuery({queryKey:[...key,"profile",lead?.id],enabled:!!lead&&allowed("visits.read"),queryFn:async({signal})=>profile.parse(await(await adminRequest(path+"/profile/"+lead?.id,{signal})).json())});
 const links=useRecords("profile",lead?.id,1,undefined,!!lead&&allowed("visits.read"));
 const [search,setSearch]=useState(""),[open,expand]=useState("");
 const stock=useQuery({enabled:!!lead&&allowed("vehicles.read"),queryKey:[...key,"vehicles",{search}],queryFn:({signal})=>api.list(search?{search}:{},signal)});
 const events=details.data?[
   {time:details.data.time,label:"Solicitação · "+details.data.source},
   ...[...details.data.visits,...details.data.appointments.filter(v=>v.linked)].map(v=>({time:v.time,label:"Visita · "+v.status})),
   ...details.data.history.map(v=>({time:v.time,label:[types[v.kind],v.status,"Rev. "+v.revision].filter(Boolean).join(" · ")})),
   ...details.data.radar.filter(v=>v.linked).map(v=>({time:v.time,label:["Radar",v.category,v.preferences].filter(Boolean).join(" · ")}))
 ].sort((x,y)=>Date.parse(y.time)-Date.parse(x.time)):[];
 const sellers=Object.fromEntries((team.data??[]).filter(x=>allowed("sales.manage")||x.id===user.id).map(x=>[x.id,x.name]));
 const fields:Fields={title:["Identificação da negociação","text",true],seller:["Vendedor",sellers,true],stage:["Etapa",choices(...stages.slice(0,-1))],next:["Acompanhar em","date"],notes:["Observações internas","memo"]};
 const agenda:Fields={title:["Tarefa","text",true],seller:["Responsável",sellers,true],due:["Prazo","date",true],priority:["Prioridade",choices("Normal","Alta","Baixa")],status:["Situação",choices("Aberta","Concluída")],notes:["Observação e resultado","memo"]};
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
 const period=(x:Revision)=>x.payload.status==="Concluída"?"Concluídas":String(x.payload.due)<today?"Atrasadas":x.payload.due===today?"Hoje":"Futuras";
 const columns=tab==="Funil"?stages:["Atrasadas","Hoje","Futuras","Concluídas"];
 const q=tab==="Funil"?deals:tasks;
 const items=q.data?.items??[];
 return <section className="stock-section gm-record">
 <div className="stock-actions"><h2>{lead?"Perfil comercial":"Comercial"}</h2>
 {!lead&&["Funil","Agenda"].map(t=><button className="button" aria-pressed={t===tab} key={t} onClick={()=>{setTab(t);setPage(1)}}>{t}</button>)}</div>
 {lead&&allowed("trade.manage")&&<Inspection id={lead.id}/>}
 {details.data&&<><p>Origem · {details.data.source} · {new Date(details.data.time).toLocaleDateString("pt-BR")}</p>
 {details.data.possible.length>0&&<details><summary>Contatos para conferir</summary>{details.data.possible.map((id,i)=><Link key={id} className="button" to={"/automotive/leads/"+id}>Possível duplicidade {i+1}</Link>)}</details>}
 <details><summary>Histórico comercial</summary><ol>{events.map((v,i)=><li key={i}>{new Date(v.time).toLocaleString("pt-BR")} · {v.label}</li>)}</ol></details>
 {(details.data.radar.length>0||details.data.appointments.length>0)&&links.data&&<details><summary>Conferir visitas e interesses ativos do Radar</summary>
 <p>Confirme a identidade antes de vincular. O consentimento do Radar permanece separado.</p>
 <RecordForm key={links.data.items[0]?.revision??0} type="profile" id={lead?.id} parent={lead?.id} entry={links.data.items[0]} fields={{}}
 extra={<>{details.data.appointments.map(v=><label key={v.id}><input type="checkbox" name="appointments" value={v.id} defaultChecked={v.linked}/>Visita · {new Date(v.time).toLocaleString("pt-BR")}</label>)}{details.data.radar.map(v=><label key={v.id}><input type="checkbox" name="radar" value={v.id} defaultChecked={v.linked}/>{v.category} · {new Date(v.time).toLocaleString("pt-BR")}</label>)}
 </>} validate={(data,form)=>{data.radar=form.getAll("radar");data.appointments=form.getAll("appointments")}} label="Salvar vínculos"/></details>}</>}
 {lead&&<details key={created}><summary>Nova negociação</summary><RecordForm type="deal" parent={lead.id} fields={fields} done={()=>add(created+1)} extra={<><label>Buscar no estoque<input type="search" maxLength={100} value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Veículo<select name="vehicle" required defaultValue={lead.vehicleId??""}><option value="">Selecione</option>{lead.vehicleId&&!stock.data?.items.some(v=>v.id===lead.vehicleId)&&<option value={lead.vehicleId}>Veículo da solicitação</option>}{stock.data?.items.map(v=><option key={v.id} value={v.id}>{v.brand} {v.model} {v.version} · {v.stockCode}</option>)}</select></label>{stock.data?.hasMore&&<small>Refine a busca para localizar outros veículos.</small>}</>}/></details>}
 {q.isError?<p role="alert">Falha ao consultar o comercial.</p>:q.isPending?<p>Carregando…</p>:!items.length?<p>{tab==="Funil"?"Abra a ficha de um interessado para iniciar uma negociação.":"Crie um acompanhamento dentro de uma negociação."}</p>:
 <div className="gm-board">{columns.map(col=>{
 const cards=items.filter(x=>(tab==="Funil"?x.payload.stage:period(x))===col);
 if(!cards.length)return null;
 return <section key={col}><h3>{col} · {cards.length}</h3>{cards.map(x=><details key={x.id} open={open===x.id} onToggle={e=>{if(e.currentTarget.open)expand(x.id);else expand(old=>old===x.id?"":old)}} className="stock-card">
 <summary>{String(x.payload.title)}<br/><small>{sellers[String(x.payload.seller)]} · {String(x.payload.due||x.payload.next||"Sem prazo")}</small></summary>
 {open===x.id&&<>
 {tab==="Funil"&&<><Link to={"/automotive/leads/"+x.parent}>Interessado ↗</Link> · <Link to={"/automotive/vehicles/"+x.vehicle}>Estoque ↗</Link></>}
 {col!=="Venda concluída"&&<RecordForm key={x.revision} type={tab==="Funil"?"deal":"task"} fields={tab==="Funil"?fields:agenda} entry={x}/>}
 {tab==="Funil"&&<details><summary>Agendar tarefa</summary><RecordForm type="task" parent={x.id} fields={agenda} done={()=>{if(!lead)setTab("Agenda")}}/></details>}
 {tab==="Funil"&&<Negotiation deal={x}/>}
 <Log type={tab==="Funil"?"deal":"task"} id={x.id} fields={tab==="Funil"?fields:agenda}/>
 </>}
 </details>)}</section>})}</div>}
 {page>1&&<button className="button" onClick={()=>setPage(page-1)}>Anterior</button>}{q.data?.more&&<button className="button" onClick={()=>setPage(page+1)}>Próximo</button>}
 </section>
}
