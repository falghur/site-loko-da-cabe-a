import { videoChapters } from "../lib/video-chapters";
import bukanShield from "./bukan/shield.webp";
import {useEffect,useRef,useState,type ReactNode} from "react";
import "../styles/training-shelf.css";

export type LessonAsset={id:string;assetType:"video"|"pdf"|"image";href:string;thumbnailHref:string|null;displayName:string;position:number;durationSeconds:number|null};
type Target={disciplineId:string;graduationId:string;disciplineName:string;graduationName:string};
export type Lesson={document?:boolean;event?:string|null;id:string;revision:number;title:string;description:string;contentMarkdown:string;category:string;assets:LessonAsset[];targets:Target[];instructorName:string|null;videoUnavailable:boolean};
type Study={id:string;saved:boolean;visited:string|null};
export type Catalog={
  study?:Study[];
  modalities:Array<{id:string;name:string;allowed:boolean;reason:"overdue"|"unknown"|"restricted"|"grade"|null}>;
  levels:Array<{id:string;disciplineId:string;name:string;color:string|null;locked:boolean;current:boolean}>;
  items:Lesson[];
};
type Props={data:Catalog;finance?:string;student:string;csrf:string;canRecord:boolean;markdown:(text:string)=>ReactNode;
  routines:(discipline:string,level:string,search:string,include:(id:string)=>boolean,favorite:(id:string)=>ReactNode,visit:(id:string)=>void)=>ReactNode; routineStudy?:Study[]};
const restriction={
  overdue:"Há uma mensalidade vencida. O acesso retorna automaticamente após a regularização.",
  unknown:"Não foi possível confirmar sua situação financeira. Consulte a escola para revisar o cadastro.",
  restricted:"Acesso temporariamente restrito. Converse com a equipe da escola.",
  grade:"A escola ainda precisa registrar sua graduação nesta modalidade."
};

function Recording({asset,item,student,csrf,canRecord,update}:{asset:LessonAsset;item:Lesson;student:string;csrf:string;canRecord:boolean;update:(seconds:number)=>void}){
  const ref=useRef<HTMLVideoElement>(null);
  const [failed,setFailed]=useState(false);
  const [warning,setWarning]=useState(false);
  const [start,setStart]=useState<number>();
  const [end,setEnd]=useState<number>();
  const videoNumber=item.assets.filter(a=>a.assetType==="video").findIndex(a=>a.id===asset.id)+1;
  const chapters=videoChapters(item.contentMarkdown, videoNumber);
  const saved=useRef(asset.position);
  const pending=useRef(Promise.resolve());
  function save(force=false){
    const el=ref.current;
    if(!canRecord||!el||!el.readyState||failed)return;
    const seconds=el.ended?asset.durationSeconds??0:Math.floor(el.currentTime);
    if(seconds===saved.current||(!force&&Math.abs(seconds-saved.current)<5))return;
    saved.current=seconds;
    update(seconds);
    pending.current=pending.current.then(async()=>{
      const response=await fetch('/api/portal/training-library/'+student+'/materials/'+item.id+'/progress/'+asset.id,{
        method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify({seconds}),
        credentials:"same-origin",keepalive:true,cache:"no-store"
      });
      if(!response.ok)throw new Error();
      setWarning(false);
    }).catch(()=>{saved.current=-1;setWarning(true)});
  }
  useEffect(()=>{
    const flush=()=>save(true);
    window.addEventListener("pagehide",flush);
    return ()=>{window.removeEventListener("pagehide",flush)};
  },[]);
  return <>
    <video ref={ref} controls playsInline preload="metadata" src={asset.href} aria-label={asset.displayName}
      onLoadedMetadata={e=>{if(asset.position>0 && asset.position<(asset.durationSeconds??0))e.currentTarget.currentTime=asset.position}}
      onTimeUpdate={({currentTarget:v})=>{if(start!==undefined&&end!==undefined&&v.currentTime>=end)v.currentTime=start;save()}} onPause={()=>save(true)} onEnded={()=>save(true)} onError={()=>setFailed(true)}/>
    <div className="training-levels">
      <label>Velocidade <select onChange={e=>{if(ref.current)ref.current.playbackRate=Number(e.target.value)}} defaultValue="1">
        {[0.5,0.75,1,1.25,1.5,2].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select></label>
      <button onClick={()=>{setStart(ref.current?.currentTime);setEnd(undefined)}}>Início {start?.toFixed(1)}</button>
      <button disabled={start===undefined} onClick={()=>{const v=ref.current;if(v&&start!==undefined&&v.currentTime>start){setEnd(v.currentTime);v.currentTime=start}}}>Repetir até {end?.toFixed(1)??"aqui"}</button>
      {start!==undefined&&<button onClick={()=>{setStart(undefined);setEnd(undefined)}}>Limpar trecho</button>}
      {chapters.map(([label,min,sec],i)=><button key={i} onClick={()=>{if(ref.current)ref.current.currentTime=Number(min)*60+Number(sec)}}>{label}</button>)}
    </div>
    {failed&&<p role="alert">Vídeo indisponível. Atualize a biblioteca ou consulte a escola.</p>}
    {warning&&<p role="status">Não foi possível salvar a posição do vídeo. Confira sua conexão.</p>}
  </>;
}

function cover(item:Lesson){
  return item.assets.find(a=>a.assetType==="image")?.thumbnailHref??item.assets.find(a=>a.assetType==="video")?.thumbnailHref;
}
export function TrainingShelf({data,student,csrf,canRecord,finance,markdown,routines,routineStudy}:Props){
  const requested=new URLSearchParams(location.search).get("material");
  const initial=data.items.find(i=>i.id===requested);
  const [discipline,select]=useState(data.modalities.find(m=>m.id===new URLSearchParams(location.search).get("modalidade"))?.id??initial?.targets[0].disciplineId??data.modalities.find(m=>m.allowed)?.id??data.modalities[0]?.id);
  const [level,setLevel]=useState(()=>data.levels.find(l=>l.disciplineId===discipline&&!l.locked&&l.id===new URLSearchParams(location.search).get("faixa"))?.id??"");
  const [category,setCategory]=useState("");
  const [search,setSearch]=useState("");
  const [current,setCurrent]=useState(initial?.id);
  const [positions,setPositions]=useState<Record<string,number>>({});
  const dialog=useRef<HTMLDialogElement>(null);
  const active=data.modalities.find(m=>m.id===discipline);
  const available=data.items.filter(i=>i.targets.some(t=>t.disciplineId===discipline&&(!level||t.graduationId===level)));
  const categories=[...new Set(available.map(i=>i.category))];
  const term=search.trim().toLocaleLowerCase("pt-BR");
  const event=new URLSearchParams(location.search).get("evento");
  const [list,setList]=useState(()=>event?"event":new URLSearchParams(location.search).get("lista")==="documentos"?"documents":"");
  const [study,setStudy]=useState(()=>new Map([...(data.study??[]),...(routineStudy??[])].map(row=>[row.id,row])));
  const [error,setError]=useState("");
  async function change(kind:"material"|"routine",id:string,action:"visit"|"save"|"remove"){
    if(!canRecord)return;
    try{
      const res=await fetch("/api/portal/study/"+student,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify({id,action,kind})});
      if(!res.ok)throw new Error();
      const row:Study=await res.json();
      setStudy(old=>new Map(old).set(id,row));setError("");
    }catch{setError("Não foi possível atualizar sua lista. Atualize a biblioteca e tente novamente.")}
  }
  const include=(id:string)=>!list||Boolean(list==="saved"?study.get(id)?.saved:study.get(id)?.visited);
  function favorite(id:string,kind:"material"|"routine"){
    const marked=!!study.get(id)?.saved;
    return canRecord&&<div className="training-levels"><button aria-pressed={marked} onClick={()=>void change(kind,id,marked?"remove":"save")}>{marked?"★ Na minha lista":"☆ Salvar na lista"}</button>{error&&<small role="alert">{error}</small>}</div>
  }
  const items=available.filter(i=>(list==="event"?i.event===event:list==="documents"?i.document:include(i.id))&&(!category||i.category===category)&&[i.title,i.description,i.category,i.instructorName].join(" ").toLocaleLowerCase("pt-BR").includes(term));
  if(list==="recent")items.sort((a,b)=>String(study.get(b.id)?.visited).localeCompare(String(study.get(a.id)?.visited)));
  const index=items.findIndex(i=>i.id===current);
  const item=items[index];
  const levels=data.levels.filter(l=>l.disciplineId===discipline);
  function open(next?:string){
    dialog.current?.querySelectorAll("video").forEach(video=>video.pause());
    setCurrent(next);
    const url=new URL(location.href);
    if(next)url.searchParams.set('material',next);else url.searchParams.delete('material');
    history.replaceState(history.state,"",url);
  }
  useEffect(()=>{
    if(item){void change("material",item.id,"visit");dialog.current?.showModal();dialog.current?.scrollTo(0,0);}
    else dialog.current?.close();
  },[item]);
  const routineList=list!=="documents"&&list!=="event"&&!category&&active?.allowed?routines(discipline,level,term,include,id=>favorite(id,"routine"),id=>void change("routine",id,"visit")):null;
  if(!active)return <p role="status" className="portal-empty">Nenhuma matrícula ativa para consultar a biblioteca.</p>;
  return <section className="training-shelf" aria-label="Técnicas e rotinas">
    {requested&&!initial&&!current&&!data.items.some(i=>i.id===requested)&&<p role="status">Conteúdo indisponível para este acesso.</p>}
    <header className="study-identity">
      {/krav|bukan/i.test(active.name)?<img src={bukanShield.src} alt="" width="54" height="62"/>:
       /shen.?zhen|kung.?fu/i.test(active.name)&&<><img className="portal-logo-dark" src="/branding/shen-zhen-tao-symbol-dark.webp" width="54" height="54" alt=""/><img className="portal-logo-light" src="/branding/shen-zhen-tao-symbol-light.webp" width="54" height="54" alt=""/></>}
      <div><strong>{active.name}</strong><small>{data.levels.find(l=>l.disciplineId===discipline&&l.current)?.name}</small></div>
    </header>
    <div className="training-tools">
      <label>Modalidade<select value={discipline} onChange={e=>{select(e.target.value);setLevel("");setCategory("");setSearch("")}}>
        {data.modalities.map(m=><option value={m.id} key={m.id}>{m.name}{!m.allowed?" · Restrita":""}</option>)}
      </select></label>
      {active.allowed&&<>
        <label>Minha lista<select value={list} onChange={e=>setList(e.target.value)}><option value="">Tudo</option>{event&&<option value="event">Materiais do evento</option>}<option value="documents">Documentos e orientações</option><option value="saved">Favoritos</option><option value="recent">Consultados</option></select></label>
        <label>Categoria<select value={category} onChange={e=>setCategory(e.target.value)}>
          <option value="">Todas</option>{categories.map(c=><option key={c}>{c}</option>)}
        </select></label>
        <label>Buscar<input type="search" value={search} placeholder="Técnica ou rotina" onChange={e=>setSearch(e.target.value)}/></label>
      </>}
    </div>
    <div className="training-levels">
      {active.allowed&&<button aria-pressed={!level} onClick={()=>{setLevel("");setCategory("")}}>Todas liberadas</button>}
      {levels.map(l=><button key={l.id} disabled={l.locked||!active.allowed} aria-pressed={level===l.id} onClick={()=>{setLevel(l.id);setCategory("")}}>
        <i style={{backgroundColor:l.color??undefined}}/>{l.name}{l.current?" · Atual":l.locked?" · Bloqueada":""}
      </button>)}
    </div>
    {!active.allowed?<article className="portal-card" role="status"><h2>Acesso à biblioteca</h2>
      <p>{restriction[active.reason??"restricted"]}</p>{finance&&active.reason!=="grade"&&<a href={finance}>Consultar financeiro →</a>}</article>:<>
      {!items.length&&!routineList&&<p className="portal-empty" role="status">{list||search||category||level?"Nenhum resultado para estes filtros.":"Nenhum conteúdo publicado para sua graduação."}</p>}
      <div className="training-cards">{items.map(entry=>{
        const photo=cover(entry);
        const videos=entry.assets.filter(a=>a.assetType==="video");
        const total=videos.reduce((n,a)=>n+(a.durationSeconds??0),0);
        const position=videos.reduce((n,a)=>n+(positions[a.id]??a.position),0);
        const ranks=levels.filter(l=>entry.targets.some(t=>t.graduationId===l.id&&t.disciplineId===discipline));
        return <button className="training-lesson" key={entry.id} onClick={()=>open(entry.id)}>
          <span className="training-cover">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
              {videos.length ? <path d="M6 3L21 12L6 21Z"/> : <path d="M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20"/>}
            </svg>
            {photo&&<img loading="lazy" src={photo} alt="" onError={e=>e.currentTarget.hidden=true}/>}
            <span>{videos.length?"▶ "+Math.ceil(total/60)+" min":"Material"}</span></span>
          <small>{study.get(entry.id)?.saved?"★ ":""}{entry.category}</small><strong>{entry.title}</strong>
          <span>{ranks.map(r=>r.name).join(" · ")}</span>
          {total>0&&<progress aria-label="Reprodução" max={total} value={position}/>}
        </button>;
      })}</div>
      {routineList}
    </>}
    <dialog ref={dialog} aria-labelledby="lesson-title" onCancel={e=>{e.preventDefault();open()}}>
      {item&&<div key={item.id}>
        <header><small>{item.category}</small><button aria-label="Fechar" onClick={()=>open()}>×</button></header>
        <h2 id="lesson-title">{item.title}</h2>
        <p>{active.name} · {[...new Set(item.targets.filter(t=>t.disciplineId===discipline).map(t=>t.graduationName))].join(" · ")}</p>
        {favorite(item.id,"material")}{item.instructorName&&<p>Professor responsável · {item.instructorName}</p>}
        {item.assets.filter(a=>a.assetType==="video").map(a=><Recording key={a.id} item={item} asset={{...a,position:positions[a.id]??a.position}}
          student={student} csrf={csrf} canRecord={canRecord} update={n=>setPositions(old=>({...old,[a.id]:n}))}/>)}
        {item.videoUnavailable&&<p role="status">Vídeo indisponível no momento.</p>}
        {item.description&&<p>{item.description}</p>}
        {item.contentMarkdown&&<div className="portal-library-text">{markdown(item.contentMarkdown)}</div>}
        {item.assets.filter(a=>a.assetType!=="video").map(a=><a key={a.id} className="training-attachment" href={a.href} target="_blank" rel="noreferrer">
          {a.thumbnailHref&&<img src={a.thumbnailHref} alt=""/>}{a.displayName} ↗</a>)}
        {canRecord&&<Questions item={item} student={student} csrf={csrf}/>}
        <p className="portal-help">Assistir ao vídeo não altera sua avaliação nem sua graduação.</p>
        <footer><button disabled={!index} onClick={()=>open(items[index-1]?.id)}>← Anterior</button>
          <button disabled={index===items.length-1} onClick={()=>open(items[index+1]?.id)}>Próximo →</button></footer>
      </div>}
    </dialog>
  </section>;
}

type Interaction={questions:boolean;acknowledge:boolean;total:number;messages:{id:string;question:string;answer:string|null}[]};
type StudyProfile={student:string;csrf:string};
async function post<T>(path:string,csrf:string,data:unknown):Promise<T>{
  const response=await fetch("/api/portal/"+path,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify(data)});
  if(!response.ok)throw new Error();
  return response.json()
}
function Questions({item,student,csrf}:StudyProfile&{item:Lesson}){
  const [data,show]=useState<Interaction>(),[busy,lock]=useState(false),[message,say]=useState("");
  async function send(body:unknown){
    lock(true);
    try{
      show(await post<Interaction>("study/"+student+"/"+item.id,csrf,body));say("");
    }catch{say("Não foi possível consultar ou enviar. Aguarde um minuto e atualize a biblioteca.")}
    finally{lock(false)}
  }
  useEffect(()=>{void send({action:"read"})},[item.id,student]);
  return <>
    {data?.acknowledge&&<div className="training-levels"><button disabled={busy||!!data.total} onClick={()=>void send({action:"ack",revision:item.revision})}>{data.total?"Leitura confirmada":"Confirmar leitura"}</button>
      <small>Esta confirmação registra apenas a leitura desta versão.</small></div>}
    {data?.questions&&<details><summary>Dúvidas para o professor · {data.messages.length}</summary>
      {data.messages.map(m=><article key={m.id}><p>{m.question}</p><strong>{m.answer??"Aguardando resposta"}</strong></article>)}
      <form className="training-tools" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;void send({action:"ask",question:new FormData(form).get("question")});}}>
        <label>Pergunta privada sobre o material<input required name="question" minLength={3} maxLength={600} placeholder="Evite dados pessoais ou de saúde"/></label>
        <button disabled={busy}>Enviar dúvida</button></form>
    </details>}
    {message&&<p role="alert">{message}</p>}
  </>
}

export function Referral({student,csrf}:StudyProfile){
 const [state,set]=useState<{enabled:boolean;code:string|null}>();
 const [notice,say]=useState("");
 async function change(action:string){
   try{set(await post<{enabled:boolean;code:string|null}>("referrals/"+student,csrf,{action}));say("")}
   catch{say("Não foi possível atualizar a indicação. Confira sua conexão e tente mais tarde.")}
 }
 useEffect(()=>{void change("get")},[student]);
 if(!state?.enabled)return null;
 return <details className="portal-card"><summary>Indicar a escola</summary>
 <p>Compartilhe o convite para solicitar uma aula experimental.</p>
 <div className="training-tools">{state.code?<><label>Link pessoal<input readOnly onFocus={e=>e.target.select()} value={location.origin+"/contato/?indicacao="+state.code+"#aula-experimental"}/></label>
 <button onClick={()=>void change("revoke")}>Revogar link</button></>:<button onClick={()=>void change("create")}>Criar link</button>}</div>
 <p role="status">{notice}</p></details>
}

type Survey={id:string;title:string;message:string};
export function Experience({student,csrf}:StudyProfile){
 const [list,set]=useState<Survey[]>(),[choice,choose]=useState("suggestion"),[notice,say]=useState(""),[busy,wait]=useState(false);
 const current=list?.find(item=>item.id===choice);
 async function send(form?:HTMLFormElement){
   const values=new FormData(form);
   wait(true);
   try{
     const data=await post<{surveys:Survey[]}>("experience/"+student,csrf,form?{
       action:"send",announcementId:current?.id??null,category:current?"survey":choice,
       score:Number(values.get("score"))||null,message:values.get("message")
     }:{action:"get"});
     set(data.surveys);form?.reset();choose("suggestion");say(form?"Obrigada pela contribuição.":"");
   }catch{say(form?"Envio indisponível. Confira a matrícula e aguarde um minuto entre mensagens.":"Consulta indisponível. Confira a matrícula e tente novamente.")}
   finally{wait(false)}
 }
 return <details className="portal-card" onToggle={e=>{if(e.currentTarget.open&&!list&&!busy)void send()}}>
  <summary>Sugestões e pesquisas</summary>
  {list && <form onSubmit={e=>{e.preventDefault();void send(e.currentTarget)}}>
   <p>A escola registra sua identificação. Não inclua dados de saúde ou de outras pessoas.</p>
   <label>Assunto<select value={choice} onChange={e=>choose(e.currentTarget.value)}>
    <option value="suggestion">Sugestão</option><option value="class">Aula</option><option value="portal">Portal</option><option value="event">Evento</option>
    {list.map(item=><option key={item.id} value={item.id}>Pesquisa · {item.title}</option>)}
   </select></label>
   {current && <p>{current.message}</p>}
   <label>Satisfação de 1 a 5<select name="score"><option value="">Sem nota</option>{[1,2,3,4,5].map(v=><option key={v}>{v}</option>)}</select></label>
   <label>Mensagem<textarea name="message" required minLength={3} maxLength={1200}/></label>
   <button className="button" disabled={busy}>Enviar à escola</button>
  </form>}
  <p role="status">{busy?"Aguarde…":notice}</p>
 </details>
}
