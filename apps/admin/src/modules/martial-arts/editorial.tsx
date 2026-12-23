import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {adminRequest,type Identity,type Organization} from "../../lib/auth-api";
import {Modal} from "../../components/modal";
import {Button} from "../../components/ui";
import {SectionImagePicker} from "./settings";

const names={guide:"Comece aqui",timeline:"Galeria histórica",article:"Revista",campaign:"Campanha",tour:"Tour pela escola",story:"Relato autorizado",kids:"Kung Fu Infantil",hero:"Abertura e seções da página inicial",method:"Metodologia",faculty:"Professores",offer:"Oferta pública"};
const homeSections={about:"Sobre a escola",benefits:"Benefícios",schedule:"Horários",team:"Professores",gallery:"Galeria",videos:"Vídeos",store:"Loja"};
type Block=keyof typeof homeSections;
const defaultOrder=Object.keys(homeSections) as Block[];
type Content={sections?:Block[];facultyId?:string|null;eventId?:string|null;kind:keyof typeof names;title:string;category:string;audience:string;body:string;order:number;discipline:string|null;photo:string|null;video:string|null;plan:string|null;planRevision:number|null;day:string|null;starts:string|null;ends:string|null};
type Article={id:string;content:Content;state:"published"|"draft"|"archived";revision:number};
type Options={people:{id:string;name:string}[];events:{id:string;name:string}[];site:string|null;items:Article[];media:{id:string;title:string}[];plans:{id:string;name:string;revision:number;price:string;months:number}[]};
type Props={org:Organization;user:Identity};
const blank=():Article=>({id:crypto.randomUUID(),revision:0,state:"draft",content:{kind:"article",title:"",body:"",category:"",audience:"",order:0,discipline:null,photo:null,video:null,plan:null,planRevision:null,day:null,starts:null,ends:null}});
export function EditorialDesk({org,user}:Props){
 const [opened,open]=useState(true);
 const [item,edit]=useState<Article>();
 const [mobile,resize]=useState(false),[notice,say]=useState(""),[busy,lock]=useState(false);
 const root="/admin/martial-arts/"+org.id;
 const plans=org.permissions.includes("martial_arts.plans.manage")&&org.permissions.includes("martial_arts.plans.read");
 const query=useQuery({enabled:opened,queryKey:["school",user.id,org.id,"editorial",plans],queryFn:async({signal})=>{
   const result:Options=await(await adminRequest(root+"/editorial"+(plans?"?plans=yes":""),{signal})).json();
   const disciplines:{id:string;name:string;published:boolean}[]=org.permissions.includes("martial_arts.disciplines.read")?await(await adminRequest(root+"/disciplines",{signal})).json():[];
   return {...result,disciplines:disciplines.filter(d=>d.published)}
 }});
 const c=item?.content;
 const order=c?.sections??defaultOrder;
 const change=(patch:Partial<Content>)=>{if(item)edit({...item,content:{...item.content,...patch}})};
 async function save(state:Article["state"]){
   if(!item||busy)return;
   if(state==="published"&&!confirm("Confirma que o texto, as mídias, o público e eventuais preços estão autorizados para divulgação pública?"))return;
   if(state==="archived"&&!confirm("Retirar esta publicação do site?"))return;
   lock(true);
   try{
     await adminRequest(root+"/editorial",{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify({...item,state,approved:state==="published"})});
     await query.refetch();edit(undefined);say(state==="published"?"Publicação registrada.":state==="draft"?"Rascunho salvo.":"Publicação arquivada.");
   }catch(error){say(error instanceof Error?error.message:"Não foi possível salvar.")}finally{lock(false)}
 }
 return <details open={opened} className="school-panel" onToggle={e=>open(e.currentTarget.open)}>
 <summary>Editor do site e revista</summary>
 <p>Um rascunho preserva a última publicação. A ordem menor aparece primeiro em cada seção.</p>
 <Button onClick={()=>{say("");edit(blank())}}>Nova publicação</Button>
 {query.isError&&<p role="alert">Editor indisponível.</p>}
 {query.isFetching&&<p role="status">Consultando publicações…</p>}
 {query.data?.items.length===0&&<p>Nenhuma publicação criada.</p>}
 {query.data?.items.map(entry=><div className="stock-actions" key={entry.id}>
 <strong>{entry.content.title}</strong><span>{names[entry.content.kind]} · v{entry.revision} · {{published:"Publicado",archived:"Arquivado",draft:"Rascunho"}[entry.state]}</span>
 <Button onClick={()=>{say("");edit(entry)}}>Revisar</Button>
 {entry.content.kind==="campaign"&&entry.state==="published"&&<CampaignLink site={query.data?.site} id={entry.id}/>}
 </div>)}
 {!item&&<p role="status">{notice}</p>}
 {item&&c&&<Modal drawer title="Editor do site" busy={busy} close={()=>edit(undefined)}>
 <form className="school-form-grid" onSubmit={e=>{e.preventDefault();void save("draft")}}>
 <label>Seção<select value={c.kind} onChange={e=>change({kind:e.target.value as Content["kind"],sections:undefined,facultyId:null,eventId:null,plan:null,planRevision:null,video:null})}>
 {Object.entries(names).filter(([key])=>key!=="offer"||plans).map(([key,value])=><option value={key} key={key}>{value}</option>)}</select></label>
 {c.kind==="hero"&&<fieldset className="school-form-wide"><legend>Seções opcionais da página inicial</legend>
 <p>A abertura de menor ordem define a composição. Turmas, navegação e contato são preservados. Cada seção depende do conteúdo disponível.</p>
 {[...order,...defaultOrder.filter(k=>!order.includes(k))].map((k,i)=><div key={k} className="stock-actions">
   <button type="button" role="switch" aria-checked={order.includes(k)} onClick={()=>change({sections:order.includes(k)?order.filter(b=>b!==k):[...order,k]})}>{homeSections[k]} · {order.includes(k)?"Visível":"Oculta"}</button>
   {order.includes(k)&&[-1,1].map(step=><button type="button" key={step} aria-label={(step<0?"Subir ":"Descer ")+homeSections[k]} disabled={!order[i+step]} onClick={()=>{
     const next=[...order];next.splice(i,1);next.splice(i+step,0,k);change({sections:next});
   }}>{step<0?"↑":"↓"}</button>)}
 </div>)}</fieldset>}
 <label>Ordem<input type="number" min={0} max={999} value={c.order} onChange={e=>change({order:Number(e.target.value)})}/></label>
 <label className="school-form-wide">Título<input required maxLength={150} value={c.title} onChange={e=>change({title:e.target.value})}/></label>
 <label className="school-form-wide">Texto<textarea required maxLength={12000} rows={5} value={c.body} onChange={e=>change({body:e.target.value})}/></label>
 <label>Categoria<input maxLength={90} value={c.category} onChange={e=>change({category:e.target.value})}/></label>
 <label>Público-alvo<input maxLength={90} value={c.audience} onChange={e=>change({audience:e.target.value})}/></label>
 {c.kind==="faculty"&&<><label>Professor publicado<select value={c.facultyId??""} onChange={e=>change({facultyId:e.target.value||null,eventId:null})}><option value="">Equipe</option>{query.data?.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 {c.facultyId&&<label>Evento público<select value={c.eventId??""} onChange={e=>change({eventId:e.target.value||null})}><option value="">Sem vínculo</option>{query.data?.events.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</>}
 <label>Modalidade<select value={c.discipline??""} onChange={e=>change({discipline:e.target.value||null})}><option value="">Geral</option>{query.data?.disciplines.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
 <label>Data do acontecimento<input type="date" required={c.kind==="timeline"} value={c.day??""} onChange={e=>change({day:e.target.value||null})}/></label>
 <label>Exibir a partir de<input type="date" value={c.starts??""} onChange={e=>change({starts:e.target.value||null})}/></label>
 <label>Até<input type="date" value={c.ends??""} onChange={e=>change({ends:e.target.value||null})}/></label>
 {c.kind==="offer"?<label className="school-form-wide">Plano e preço autorizados<select value={c.plan??""} onChange={e=>change({plan:e.target.value||null,planRevision:query.data?.plans.find(p=>p.id===e.target.value)?.revision??null})}>
 <option value="">Selecione</option>{query.data?.plans.map(p=><option value={p.id} key={p.id}>{p.name} · R$ {BigInt(p.price)/100n+""},{p.price.padStart(3,"0").slice(-2)} por {p.months} mês(es)</option>)}</select></label>:<>
 <label className="school-form-wide">Vídeo público {c.kind==="hero"?"institucional enviado para a página inicial":"da galeria"}<select value={c.video??""} onChange={e=>change({video:e.target.value||null})}>
 <option value="">Sem vídeo</option>{query.data?.media.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label>
 {org.permissions.includes("martial_arts.content.read")&&<SectionImagePicker org={org} user={user} title="Capa publicada" value={c.photo} onChange={photo=>change({photo})}/>}</>}
 <div className="school-form-wide">
 <Button type="button" onClick={()=>resize(!mobile)}>Prévia · {mobile?"Celular":"Desktop"} ↔</Button>
 <article className="school-panel" style={{maxWidth:mobile?390:"100%",overflowWrap:"anywhere",marginBlock:"1rem"}}>
 {c.photo&&<img src={root+"/media/"+c.photo+"/medium"} alt="" style={{width:"100%",maxHeight:230,objectFit:"contain"}}/>}
 {c.video&&<p>Vídeo · {query.data?.media.find(v=>v.id===c.video)?.title??"Verifique a publicação"}</p>}
 <small>{c.category} · {c.audience}</small><h2>{c.title}</h2><p style={{whiteSpace:"pre-line"}}>{c.body}</p>
 {c.kind==="hero"&&<div aria-label="Prévia da ordem" style={{display:"grid",gap:8}}>
 <strong>Explore cada turma</strong>
 {order.map(k=><div key={k} style={{borderBlockStart:"1px solid currentColor",paddingBlock:10}}>{homeSections[k]}</div>)}
 <strong>Contato</strong></div>}
 </article>
 <p role="status">{notice}</p><div className="stock-actions"><Button disabled={busy} type="submit">Salvar rascunho</Button>
 <Button type="button" className="primary" disabled={busy} onClick={e=>{if(e.currentTarget.form?.reportValidity())void save("published")}}>Publicar</Button>
 {!!item.revision&&<Button type="button" disabled={busy} onClick={()=>void save("archived")}>Arquivar</Button>}</div></div>
 </form></Modal>}</details>
}

function CampaignLink({site,id}:{site?:string|null;id:string}){
 const [qr,set]=useState(""),[error,fail]=useState(false);
 const url=(site??"")+"/campanhas/"+id+"/";
 async function generate(){
  try{
   const {default:encoder}=await import("qrcode");
   set(await encoder.toDataURL(url,{margin:2,width:320}));fail(false);
  }catch{fail(true)}
 }
 if(!site)return <code>{url}</code>;
 return <details><summary>Compartilhar campanha</summary>
  <a href={url} target="_blank" rel="noreferrer" style={{overflowWrap:"anywhere"}}>{url}</a>
  {qr?<a download="campanha.png" href={qr}><img src={qr} width="200" height="200" alt="Baixar QR Code da campanha"/></a>:<Button onClick={()=>void generate()}>Gerar QR Code</Button>}
  {error&&<p role="alert">QR Code indisponível.</p>}
 </details>
}
