import {useState,type ReactNode} from "react";
import {useMutation,useQuery} from "@tanstack/react-query";
import {z} from "zod";
import {adminRequest} from "../../../lib/auth-api";
import {useInventory} from "./context";
import type {Vehicle} from "./api";
import {formatPrice,parsePrice} from "./format";

const row=z.object({id:z.uuid(),parent:z.uuid().nullable(),vehicle:z.uuid().nullable(),time:z.string(),actor:z.string().nullable(),revision:z.number(),payload:z.record(z.string(),z.unknown())});
export type Revision=z.infer<typeof row>;
type Input="text"|"date"|"amount"|"number"|"memo"|"switch"|"slugs"|Record<string,string>;
export type Fields=Record<string,[string,Input,boolean?]>;
export const choices=(...options:string[])=>Object.fromEntries(options.map(v=>[v,v||"Não informado"]));
const result=z.object({items:z.array(row),more:z.boolean()});
export function useRecords(type:string,id?:string,page=1,parent?:string,enabled=true){
 const {organization,key}=useInventory();
 const path="/admin/automotive/"+organization.id+"/records/"+type;
 return useQuery({enabled,queryKey:[...key,type,id,page,parent],queryFn:async({signal})=>result.parse(await(await adminRequest(path+"?page="+page+(id?"&id="+id:"")+(parent?"&parent="+parent:""),{signal})).json())});
}
export function RecordForm({type,fields,entry,id,vehicle,parent,extra,validate,label="Salvar revisão",done,disabled=false}:{type:string;fields:Fields;entry?:Revision;id?:string;vehicle?:string;parent?:string;extra?:ReactNode;validate?:(data:Record<string,unknown>,form:FormData)=>void;label?:string;done?:(id:string)=>void;disabled?:boolean}){
 const {user,organization,invalidate}=useInventory();
 const [fresh]=useState(()=>crypto.randomUUID());
 const uid=entry?.id??id??fresh;
 const action=useMutation({mutationFn:async(form:FormData)=>{
  const payload:Record<string,unknown>={};
  for(const [name,[,input]] of Object.entries(fields)){
    const raw=String(form.get(name)??"").trim();
    payload[name]=input==="switch"?raw==="on":input==="number"?Number(raw):input==="amount"?parsePrice(raw):input==="slugs"?raw.split(/[,\s]+/).filter(Boolean):raw;
  }
  validate?.(payload,form);
  await adminRequest("/admin/automotive/"+organization.id+"/records/"+type,{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},
    body:JSON.stringify({id:uid,revision:entry?.revision??0,vehicle:entry?.vehicle??vehicle??form.get("vehicle")??null,parent:entry?.parent??parent??null,payload})});
 },onSuccess:async()=>{await invalidate();done?.(uid)}});
 return <form onSubmit={e=>{e.preventDefault();action.mutate(new FormData(e.currentTarget))}}>
 <fieldset className="gm-fields" disabled={disabled||action.isPending}>
 {Object.entries(fields).map(([name,[label,input,required]])=>{
   const initial=entry?.payload[name];
   const value=String(initial??"");
   const props={name,required,defaultValue:value};
   return <label key={name}>{label}
   {typeof input==="object"?<select {...props}>{Object.entries(input).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select>
   :input==="switch"?<input name={name} role="switch" type="checkbox" defaultChecked={initial===true}/>
   :input==="memo"?<textarea {...props} rows={3}/>
   :input==="amount"?<input {...props} inputMode="decimal" defaultValue={typeof initial==="number"?formatPrice(initial,false):""}/>
   :<input {...props} type={input==="slugs"?"text":input} min={input==="number"?0:undefined}/>}</label>;
 })}
 {extra}</fieldset>
 {action.isError&&<p role="alert">{action.error.message}</p>}
 {action.isSuccess&&<p role="status">Alterações registradas.</p>}
 {!disabled&&<button className="button primary" disabled={action.isPending||(!entry&&action.isSuccess)}>{action.isPending?"Salvando…":label}</button>}
 </form>;
}
export function Log({type,id,fields}:{type:string;id:string;fields:Fields}){
 const [page,set]=useState(1);
 const [expanded,setExpanded]=useState(false);
 const q=useRecords(type,id,page,undefined,expanded);
 return <details onToggle={e=>setExpanded(e.currentTarget.open)}><summary>Histórico de revisões</summary>{q.isError&&<p role="alert">Histórico indisponível.</p>}
 {q.data?.items.map(r=><details key={r.revision}><summary>v{r.revision} · {new Date(r.time).toLocaleString("pt-BR")}</summary>
 <p>Operador {r.actor??"Solicitação pública"}</p>
 {Object.entries(fields).map(([key,[name,input]])=>{
   const val=r.payload[key];
   if(val==null||val==="")return null;
   return <p key={key}><strong>{name}</strong> {input==="amount"?formatPrice(Number(val)):typeof input==="object"?input[String(val)]:typeof val==="boolean"?val?"Sim":"Não":String(val)}</p>
 })}</details>)}
 {page>1&&<button className="button" onClick={()=>set(page-1)}>Anterior</button>}{q.data?.more&&<button className="button" onClick={()=>set(page+1)}>Próximo</button>}</details>
}
const check=choices("Não verificado","Confirmado","Não disponível","Consultar equipe");
const room:Fields={
 location:["Presença física",{unknown:"Localização não confirmada",here:"Na loja",away:"Fora da loja",coming:"Aguardando chegada"}],
 permission:["Apresentação presencial",{ask:"Sob consulta",yes:"Liberada",no:"Suspensa"}],entered:["Entrada efetiva no estoque","date"],arrival:["Previsão de chegada","date"],internal:["Localização interna","text"],
 preparation:["Preparação",choices("","Aguardando chegada","Recebido","Em revisão","Em reparo","Em higienização","Preparação documental","Aguardando fotografias","Pronto para exposição")],
 owner:["Responsável","text"],deadline:["Prazo","date"],pending:["Pendências internas","memo"],
 manual:["Manual",check],key:["Chave reserva",check],maintenance:["Histórico de revisões",check],condition:["Conservação",check],inspection:["Inspeções",check],report:["Laudo cautelar",check],warranty:["Garantia",check],publicNote:["Observações públicas sem dados pessoais","memo"]
};
export function Showroom({entry:v}:{entry:Vehicle}){
 const {api,key,allowed}=useInventory();
 const history=useRecords("showroom",v.id),latest=history.data?.items[0];
 const gallery=useQuery({queryKey:[...key,"photos",v.id,v.revision],queryFn:({signal})=>api.gallery(v.id,signal),enabled:allowed("vehicles.read")});
 const [mode,setMode]=useState("Card");
 const tags=z.record(z.string(),z.string()).catch({}).parse(latest?.payload.photoGroups);
 return <section className="stock-section gm-record"><h2>Apresentação e preparação</h2>
 {history.isError?<p role="alert">Ficha indisponível.</p>:history.isPending?<p>Consultando…</p>:<>
 <p>{latest?new Date(latest.time).toLocaleString("pt-BR")+" · "+(room.location[1] as Record<string,string>)[String(latest.payload.location)]+" · "+(room.permission[1] as Record<string,string>)[String(latest.payload.permission)]:"Localização não confirmada · Sob consulta"}</p>
 <details><summary>Presença, preparação e transparência</summary>
 <p>A liberação é explícita e independente da preparação. Revise os dados públicos antes de salvar.</p>
 <RecordForm type="showroom" key={latest?.revision} entry={latest} id={v.id} vehicle={v.id} fields={room} disabled={!allowed("vehicles.update")||!!v.archivedAt}
 extra={gallery.data?.items.map((photo,i)=><label key={photo.id}>Foto {i+1} · {photo.alt}<select name={photo.id} defaultValue={tags[photo.id]}><option value="">Sem grupo</option><option>Exterior</option><option>Interior</option><option>Detalhes</option></select></label>)}
 validate={(data,form)=>{data.photoGroups=gallery.data?Object.fromEntries(gallery.data.items.filter(p=>form.get(p.id)).map(p=>[p.id,form.get(p.id)])):tags}}/>
 </details><Log type="showroom" id={v.id} fields={room}/></>}
 <details><summary>Recomendações e prévia</summary>
 <p>Galeria · {gallery.data?.items.length??"—"} fotos · {v.description?"Descrição preenchida":"Revisar descrição"} · {v.equipment.length} equipamentos · {latest&&latest.payload.location!=="unknown"?"Localização registrada":"Confirmar localização"}</p>
 <div className="stock-actions">{["Card","Catálogo","Detalhes","Início","Celular","Link"].map(x=><button className="button" key={x} aria-pressed={mode===x} onClick={()=>setMode(x)}>{x}</button>)}</div>
 <div className="gm-preview" data-mode={mode} style={{maxWidth:["Card","Celular","Link"].includes(mode)?350:760}}>
 {mode==="Catálogo"&&<small>Estoque · {v.stockCode}</small>}
 {mode==="Início"&&<small>{v.featured?"Destaque":"Simulação de destaque"}</small>}
 {v.coverId&&<img style={{width:"100%",maxHeight:mode==="Início"?340:220,objectFit:"cover"}} src={api.photoUrl(v.id,v.coverId)} alt="Capa"/>}
 <h3>{[v.brand,v.model,v.version].join(" ")}</h3><p>{formatPrice(v.price)}</p>
 {mode!=="Link"&&<p>{v.modelYear} · {v.mileage} km</p>}
 {["Celular","Detalhes","Link"].includes(mode)&&<p>{v.description}</p>}
 {["Detalhes","Celular"].includes(mode)&&<><p>{v.equipment.map(item=>item.name).join(" · ")}</p>
 <p>{String(latest?.payload.publicNote??"")}</p></>}
 {mode==="Link"&&v.publication==="published"&&v.slug&&<code>/veiculos/{v.slug}/</code>}</div>
 </details></section>
}
export function RecordList({type,title,fields}:{type:string;title:string;fields:Fields}){
 const [page,set]=useState(1),[seq,next]=useState(0);
 const [expanded,setExpanded]=useState(false);
 const q=useRecords(type,undefined,page,undefined,expanded);
 return <details className="stock-section gm-record" onToggle={e=>setExpanded(e.currentTarget.open)}><summary>{title}</summary>
 <details key={seq}><summary>Novo registro</summary><RecordForm type={type} fields={fields} done={()=>{next(seq+1);set(1)}}/></details>
 {q.isError?<p role="alert">Consulta indisponível.</p>:q.data?.items.map(item=><details key={item.id}><summary>{String(item.payload.title)} · {String(item.payload.state??(item.payload.published?"Publicado":"Privado"))}</summary>
 <RecordForm type={type} fields={fields} entry={item} key={item.revision}/><Log type={type} id={item.id} fields={fields}/></details>)}
 {page>1&&<button className="button" onClick={()=>set(page-1)}>Anterior</button>}{q.data?.more&&<button className="button" onClick={()=>set(page+1)}>Próximo</button>}</details>
}
const publication:Fields={title:["Título","text",true],category:["Categoria","text",true],description:["Descrição","memo",true],body:["Texto para publicação","memo"],cover:["Capa · slug de anúncio autorizado","text"],vehicles:["Veículos relacionados · slugs por vírgula","slugs"],authorized:["Confirmo autorização de publicação","switch"],state:["Estado",choices("Rascunho","Publicado","Arquivado")]};
export function Discovery(){
 const {organization}=useInventory();
 const settings=useRecords("settings",organization.id);
 return <>
 <details className="stock-section gm-record"><summary>Preferências da vitrine</summary>
 {settings.data&&<RecordForm type="settings" fields={{days:["Novas publicações em dias (0 desativa)","number",true],trade:["Aceitar solicitações de avaliação","switch"]}} id={organization.id} entry={settings.data.items[0]}/>}</details>
 <RecordList type="guide" title="Guia Guara" fields={publication}/>
 <RecordList type="delivery" title="Galeria de entregas" fields={{...publication,saleSlug:["Slug do veículo vendido e entregue","text",true],day:["Data autorizada","date"],video:["ID do depoimento em vídeo autorizado","text"]}}/>
 <RecordList type="collection" title="Coleções" fields={{title:["Título","text",true],description:["Descrição","memo"],rank:["Ordem","number"],category:["Categoria",{"":"Todas",car:"Carros",motorcycle:"Motos",other:"Outros"}],transmission:["Câmbio",{"":"Todos",automatic:"Automático",manual:"Manual",cvt:"CVT",other:"Outro"}],vehicles:["Identificadores de URL separados por vírgulas (opcional)","slugs"],cover:["Identificador da capa publicada autorizada","text"],published:["Publicar","switch"]}}/>
 </>
}
