import {useQuery} from "@tanstack/react-query";
import {useState} from "react";
import {z} from "zod";
import {adminRequest} from "../../../lib/auth-api";
import {useInventory} from "./context";
import {RecordForm,Log,choices,useRecords,type Fields} from "./records";
const costs=z.object({price:z.string().nullable(),acquisition:z.string().nullable(),expenses:z.string()});
function money(cents:bigint){
 const amount=cents<0n?-cents:cents;
 return (cents<0n?"−":"")+"R$ "+(amount/100n).toLocaleString("pt-BR")+","+String(amount%100n).padStart(2,"0");
}
const fields:Fields={category:["Categoria",choices("Aquisição","Transporte","Revisão","Reparo","Higienização","Documentação","Preparação","Outros")],value:["Valor em R$","amount",true],day:["Data","date",true],description:["Descrição","text",true],reason:["Justificativa da correção","text"]};
export function Costs({id}:{id:string}){
 const {organization,key}=useInventory();
 const [page,set]=useState(1),[seq,add]=useState(0);
 const history=useRecords("expense",undefined,page,id);
 const result=useQuery({queryKey:[...key,"costs",id],queryFn:async({signal})=>costs.parse(await(await adminRequest("/admin/automotive/"+organization.id+"/costs/"+id,{signal})).json())});
 const data=result.data,total=BigInt(data?.acquisition??0)+BigInt(data?.expenses??0);
 return <details className="stock-section gm-record"><summary>Custos e resultado registrado</summary>
 {data?<><p>Aquisição · {data.acquisition?money(BigInt(data.acquisition)):"Pendente"} · Despesas · {money(BigInt(data.expenses))} · Total registrado · {money(total)}</p>
 <p>Venda efetiva · {data.price?money(BigInt(data.price)):"Sem preço confirmado"}</p>
 {data.price&&data.acquisition&&<h3>Resultado bruto registrado · {money(BigInt(data.price)-total)}</h3>}
 <p>Confira se todos os custos foram registrados. Valores da troca e recebimentos são tratados separadamente.</p></>:result.isError?<p role="alert">Custos indisponíveis.</p>:<p>Calculando…</p>}
 <details key={seq}><summary>Lançar custo</summary><RecordForm type="expense" fields={fields} vehicle={id} parent={id} done={()=>{add(seq+1);set(1)}}/></details>
 {history.data?.items.map(r=><details key={r.id}><summary>{String(r.payload.category)} · {String(r.payload.day)} · {money(BigInt(String(r.payload.value)))}</summary><RecordForm key={r.revision} fields={fields} type="expense" entry={r}/><Log fields={fields} type="expense" id={r.id}/></details>)}
 {page>1&&<button className="button" onClick={()=>set(page-1)}>Anterior</button>}{history.data?.more&&<button className="button" onClick={()=>set(page+1)}>Próximo</button>}</details>
}
const metrics=z.object({present:z.number(),ready:z.number(),preparing:z.number(),pending:z.number(),coming:z.number(),sales:z.number(),average:z.number().nullable(),advertised:z.string(),oldest:z.array(z.object({code:z.string(),days:z.number().nullable(),published:z.number().nullable(),leads:z.number().nullable()}))});
export function Operations({org,user,dates}:{org:string;user:string;dates:{from:string;to:string}}){
 const [category,choose]=useState(""),[status,filter]=useState("");
 const params=new URLSearchParams({...dates,category,status}).toString();
 const q=useQuery({queryKey:["inventory",user,org,"operations",params],queryFn:async({signal})=>metrics.parse(await(await adminRequest("/admin/automotive/"+org+"/operations?"+params,{signal})).json())});
 const d=q.data;
 return <section className="stock-section gm-record"><h2>Operação do estoque</h2>
 <div className="gm-fields"><label>Categoria<select onChange={e=>choose(e.target.value)}><option value="">Todas</option><option value="car">Carros</option><option value="motorcycle">Motos</option><option value="other">Outros</option></select></label>
 <label>Situação comercial<select onChange={e=>filter(e.target.value)}><option value="">Todas</option><option value="available">Disponíveis</option><option value="reserved">Reservados</option><option value="sold">Vendidos</option></select></label></div>
 {d?<><dl className="stock-facts">{Object.entries({"Na loja":d.present,"Liberados na loja":d.ready,"Aguardando chegada":d.coming,"Em preparação":d.preparing,"Sem publicação":d.pending,"Disponíveis anunciados":money(BigInt(d.advertised)),"Vendas no período":d.sales,"Média até vender":d.average==null?"Sem datas suficientes":d.average+" dias"}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
 <details><summary>Permanência · até dez veículos</summary>{d.oldest.map(x=><p key={x.code}>{x.code} · Dias no estoque {x.days??"—"} · Dias desde a publicação {x.published??"—"}{x.leads!=null?" · Interessados "+x.leads:""}</p>)}</details></>:<p>{q.isError?"Indicadores indisponíveis.":"Consultando estoque…"}</p>}</section>
}
