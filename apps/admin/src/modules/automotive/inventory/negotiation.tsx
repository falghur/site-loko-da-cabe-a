import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {adminRequest} from "../../../lib/auth-api";
import {useInventory} from "./context";
import {formatPrice} from "./format";
import {choices,Log,RecordForm,useRecords,type Fields,type Revision} from "./records";

const review:Fields={description:["Identificação, km e conservação verificados","text",true],body:["Lataria","text"],inside:["Interior","text"],tires:["Pneus","text"],mechanics:["Mecânica","text"],features:["Equipamentos","text"],papers:["Documentação","text"],pending:["Pendências","text"],reason:["Justificativa","memo",true],cost:["Preparação estimada em R$","amount"],value:["Avaliação em R$","amount"],acquired:["Confirmar aquisição e criar rascunho no estoque","switch"]};
export function Inspection({id}:{id:string}){
 const trade=useRecords("trade",id),log=useRecords("review",id),last=log.data?.items[0],info=trade.data?.items[0]?.payload;
 if(trade.isError||log.isError)return <p role="alert">Avaliação indisponível.</p>;
 if(!info)return null;
 return <details className="stock-section gm-record"><summary>Usado na troca · {String(info.brand)} {String(info.model)}</summary>
 <h3>Informado pelo cliente</h3><p>{String(info.year)} · {String(info.mileage)} km · {String(info.condition)}</p>
 {Array.isArray(info.photos)&&info.photos.map((photo,i)=><img key={i} loading="lazy" width="320" style={{maxWidth:"100%"}} alt={"Foto privada "+(i+1)} src={"data:image/webp;base64,"+photo}/>)}
 <h3>Inspeção da equipe</h3>
 {typeof last?.payload.stock==="string"&&<Link to={"/automotive/vehicles/"+last.payload.stock}>Consultar rascunho de aquisição</Link>}
 <RecordForm key={last?.revision} type="review" fields={review} parent={id} id={id} entry={last} validate={p=>{if(p.acquired&&!last?.payload.stock&&!confirm("Confirmar a aquisição e abrir um rascunho sem publicar?"))throw Error("Aquisição não confirmada.")}}/>
 <Log type="review" id={id} fields={review}/></details>
}
const quote:Fields={price:["Valor negociado em R$","amount",true],discount:["Autorização de desconto","text"],terms:["Condições da proposta","memo",true],expires:["Validade","date",true],useTrade:["Incluir avaliação autorizada","switch"],state:["Situação",choices("Rascunho","Finalizada","Revogada")]};
function Offer({deal}:{deal:Revision}){
 const all=useRecords("offer",undefined,1,deal.id);
 const [fresh,next]=useState(0);
 const [link,set]=useState("");
 const {organization}=useInventory();
 async function share(id:string){
  try{
   const {token}=await(await adminRequest("/admin/automotive/"+organization.id+"/offer/"+id)).json();
   if(!/^[a-zA-Z0-9_-]{43}$/.test(token))throw Error();
   const origin=import.meta.env.VITE_AUTOMOTIVE_PUBLIC_ORIGIN||(location.hostname.endsWith("localhost")?"http://automotive.localhost:4321":"");
   if(!origin)throw Error();
   set(origin+"/proposta/#"+id+"."+token);
  }catch{set("Proposta indisponível, expirada ou sem endereço público configurado.")}
 }
 return <details><summary>Propostas comerciais</summary>
 <details key={fresh}><summary>Preparar proposta</summary><RecordForm type="offer" fields={quote} parent={deal.id} vehicle={deal.vehicle??undefined} done={()=>next(fresh+1)}/></details>
 {all.data?.items.map(r=><details key={r.id}><summary>{String(r.payload.state)} · {formatPrice(Number(r.payload.price))}</summary>
 <h3>{String(r.payload.description)}</h3><p>Preço anunciado {formatPrice(Number(r.payload.advertised))} · Troca {formatPrice(Number(r.payload.trade))} · Saldo {formatPrice(Number(r.payload.balance))}</p>
 <p>{String(r.payload.terms)} · Até {String(r.payload.expires)}</p>
 {r.payload.state==="Finalizada"&&<button className="button" onClick={()=>void share(r.id)}>Link privado e PDF</button>}
 <RecordForm key={r.revision} type="offer" fields={quote} entry={r} done={()=>set("")}/><Log type="offer" id={r.id} fields={quote}/></details>)}
 {link.startsWith("http")?<><a href={link} target="_blank" rel="noreferrer">Abrir e salvar PDF ↗</a><input aria-label="Link privado" readOnly value={link} onFocus={e=>e.target.select()}/></>:<p role="status">{link}</p>}</details>
}
function CloseSale({deal}:{deal:Revision}){
 const {api,key,allowed}=useInventory();
 const vehicle=deal.vehicle!;
 const stock=useQuery({queryKey:[...key,"vehicle",vehicle],queryFn:({signal})=>api.detail(vehicle,signal)});
 const sales=useRecords("sale",vehicle);
 const offers=useRecords("offer",undefined,1,deal.id,allowed("offers.manage"));
 const prior=sales.data?.items[0];
 const last=prior?.payload.voided?undefined:prior;
 if(last&&last.parent!==deal.id)return <p>Já existe um fechamento para este veículo.</p>;
 if(!stock.data||!sales.data)return <p>Consulte o estoque para conferir a situação.</p>;
 const fields:Fields={price:["Preço efetivo em R$","amount",true],day:["Data da venda","date",true],offer:["Proposta",{"":"Sem proposta",...Object.fromEntries((offers.data?.items??[]).filter(x=>x.payload.state==="Finalizada"||x.id===last?.payload.offer).map(x=>[x.id,formatPrice(Number(x.payload.price))+" · "+String(x.payload.expires)]))}],trade:["Veículo recebido na troca","switch"],delivery:["Entrega",choices("Pendente","Entregue")],payment:["Recebimento",choices("Não informado","Parcial","Recebido")],notes:["Observações internas","memo"],reason:["Justificativa de alteração","text",!!last],confirmed:["Confirmar os dados da venda","switch"]};
 return <details><summary>{last?"Histórico de venda":"Fechar venda"}</summary>
 <p>Venda e recebimento são registros independentes. O fechamento altera o estoque para vendido.</p>
 <RecordForm key={last?.revision} type="sale" fields={fields} entry={last??(prior?{...prior,parent:deal.id,payload:{}}:undefined)} parent={deal.id} vehicle={vehicle} id={vehicle}
 disabled={!!prior&&!allowed("vehicles.status.correct")}
 label={last?"Registrar correção":"Confirmar venda"} validate={p=>{
  p.stockRevision=stock.data.revision;
  if(!p.confirmed||!confirm("Confirmar o registro pelo valor de "+formatPrice(Number(p.price))+"?"))throw Error("Confirme a operação.");
 }}/>
 <Log type="sale" id={vehicle} fields={fields}/></details>
}
export function Negotiation({deal}:{deal:Revision}){
 const {allowed}=useInventory();
 return <>{allowed("offers.manage")&&<Offer deal={deal}/>}{allowed("sales.manage")&&allowed("vehicles.status.manage")&&<CloseSale deal={deal}/>}</>
}
