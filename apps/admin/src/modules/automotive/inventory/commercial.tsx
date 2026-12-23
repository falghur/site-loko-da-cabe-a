import { Modal } from "../../../components/modal";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { z } from "zod";
import { adminRequest, type Identity } from "../../../lib/auth-api";
import { Button, Loading } from "../../../components/ui";
import { useInventory } from "./context";

const arrivalSchema = z.object({ id: z.string().uuid(), title: z.string(), category: z.string().nullable(), brandId: z.string().nullable(), brand: z.string().nullable(),
  modelId: z.string().nullable(), model: z.string().nullable(), modelYear: z.number().nullable(), mileage: z.number().nullable(), description: z.string().nullable(),
  expectedOn: z.string().nullable(), priceCents: z.number().nullable(), featured: z.boolean(), published: z.boolean(), archived: z.boolean(), displayOrder: z.number(),
  convertedVehicleId: z.string().nullable(), revision: z.number(), videos: z.array(z.object({ id: z.string(), title: z.string(), sourceType: z.string() })),
  photos: z.array(z.object({id:z.string(),alt:z.string(),displayOrder:z.number(),width:z.number(),height:z.number(),src:z.string()})).default([]) });
type Arrival = z.infer<typeof arrivalSchema>;
const visitSettingsSchema = z.object({ organizationId: z.string(), enabled: z.boolean(), weekdays: z.array(z.number()), openingTime: z.string(), closingTime: z.string(),
  durationMinutes: z.number(), noticeHours: z.number(), advanceDays: z.number(), capacity: z.number(), blockedDates: z.array(z.string()), revision: z.number() });
type VisitSettings = z.infer<typeof visitSettingsSchema>;
const appointmentSchema = z.object({ id: z.string(), leadId: z.string().nullable(), vehicleId: z.string().nullable(), upcomingArrivalId: z.string().nullable(), name: z.string(),
  phone: z.string(), email: z.string().nullable(), purpose: z.string(), observations: z.string().nullable(), requestedAt: z.string(), confirmedAt: z.string().nullable(),
  status: z.enum(["requested", "confirmed", "rescheduled", "completed", "cancelled", "no_show"]), internalNotes: z.string().nullable(), revision: z.number(),
  selection:z.array(z.object({slug:z.string().nullable(),visit:z.string()})).default([]), vehicleSlug: z.string().nullable(), brand: z.string().nullable(), model: z.string().nullable(), arrivalTitle: z.string().nullable(),
  events: z.array(z.object({ id: z.union([z.string(), z.number()]), actorId: z.string().nullable(), event: z.string(), createdAt: z.string() })).default([]) });
type Appointment = z.infer<typeof appointmentSchema>;
const labels: Record<Appointment["status"], string> = { requested: "Solicitado", confirmed: "Confirmado", rescheduled: "Reagendado", completed: "Realizado", cancelled: "Cancelado", no_show: "Não compareceu" };
const purposes: Record<string, string> = { store: "Conhecer a loja", vehicle: "Conhecer veículo", negotiation: "Negociação", trade_in: "Avaliar troca", other: "Outro" };
const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }) : "—";
function moneyCents(value: string) {
  const normalized = value.trim().replace(/\./g, "").replace(",", ".");
  if (!/^(?:\d+)(?:\.\d{0,2})?$/.test(normalized)) throw new Error("Informe o preço estimado em reais, por exemplo 89.900,00.");
  const [whole, fraction = ""] = normalized.split("."); const result = Number(whole) * 100 + Number(fraction.padEnd(2,"0"));
  if (!Number.isSafeInteger(result)) throw new Error("O preço informado é muito alto."); return result;
}

export function ArrivalsPage({ user }: { user: Identity }) {
  const { organization, allowed, invalidate, api, categories } = useInventory();
  const root = `/admin/automotive/${encodeURIComponent(organization.id)}/arrivals`;
  const cache = useQueryClient(), key = ["upcoming-arrivals", organization.id];
  const canManage = allowed("arrivals.manage");
  const emptyArrival = { id: "", revision: 0, title: "", category: "", brandId: "", modelId: "", modelYear: "", mileage: "", description: "", expectedOn: "", price: "", featured: false, published: false, videoIds: [] as string[] };
  const [form, setForm] = useState(emptyArrival);
  const [editorOpen, setEditorOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const query = useQuery({ queryKey: key, queryFn: async ({ signal }) => arrivalSchema.array().parse((await (await adminRequest(root, { signal })).json()).items) });
  const brands = useQuery({ queryKey: ["arrival-brands",organization.id],queryFn:({signal})=>api.catalog("brands",{active:"true",page:1,pageSize:100},signal),enabled:canManage });
  const models = useQuery({ queryKey: ["arrival-models",organization.id,form.brandId],queryFn:({signal})=>api.catalog("models",{active:"true",brandId:form.brandId,page:1,pageSize:100},signal),enabled:canManage&&!!form.brandId });
  async function send(path: string, method: string, body?: object) {
    const response = await adminRequest(root + path, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível salvar o anúncio."); return data;
  }
  const save = useMutation({ mutationFn: async () => arrivalSchema.parse(await send(form.id ? `/${form.id}` : "", form.id ? "PATCH" : "POST", {
    ...(form.id ? { revision: form.revision } : {}), title: form.title, category: form.category || null, brandId: form.brandId || null, modelId: form.modelId || null,
    modelYear: form.modelYear ? Number(form.modelYear) : null, mileage: form.mileage ? Number(form.mileage) : null, description: form.description || null,
    expectedOn: form.expectedOn || null, priceCents: form.price ? moneyCents(form.price) : null,
    featured: form.featured, published: form.published, videoIds: form.videoIds,
  })), onSuccess: async saved => { setEditorOpen(false); setNotice("Anúncio salvo. Você já pode adicionar fotos e vídeos."); setForm(current=>({ ...current, id:saved.id, revision:saved.revision })); await cache.invalidateQueries({ queryKey: key }); } });
  const videos = useQuery({ queryKey: ["video-library", "automotive", organization.id], queryFn: async ({ signal }) => z.array(z.object({ id: z.string(), title: z.string(), state: z.string() })).parse((await (await adminRequest(`/admin/automotive/${encodeURIComponent(organization.id)}/videos`, { signal })).json()).items), enabled: canManage });
  const archive = useMutation({ mutationFn: (item: Arrival) => send(`/${item.id}/archive`, "POST", { revision: item.revision }), onSuccess: async () => { setNotice("Anúncio arquivado."); await cache.invalidateQueries({ queryKey: key }); } });
  const convert = useMutation({ mutationFn: (item: Arrival) => send(`/${item.id}/convert`, "POST", {}), onSuccess: async (_result, item) => { setNotice("Veículo criado como rascunho. Complete os campos obrigatórios para publicar."); await cache.invalidateQueries({ queryKey: key }); await invalidate(); } });
  const edit = (item: Arrival) => {
    setNotice(""); save.reset(); setEditorOpen(true);
    setForm({ id: item.id, revision: item.revision, title: item.title, category: item.category ?? "", brandId: item.brandId ?? "", modelId: item.modelId ?? "",
    modelYear: item.modelYear ? String(item.modelYear) : "", mileage: item.mileage ? String(item.mileage) : "", description: item.description ?? "", expectedOn: item.expectedOn ?? "",
    price: item.priceCents !== null ? (item.priceCents / 100).toFixed(2).replace(".", ",") : "", featured: item.featured, published: item.published, videoIds: item.videos.map(video => video.id) });
  };
  return <main className="stock-page"><header className="stock-header"><div><h1>O que vem por aí</h1><p>Gerencie anúncios, publicação e conversão para o estoque.</p></div></header>
    {canManage && <div><Button className="primary" onClick={() => {
      setForm(emptyArrival); setNotice(""); save.reset(); setEditorOpen(true);
    }}>Novo anúncio</Button></div>}
    {canManage && editorOpen && <Modal drawer title={form.id ? "Editar anúncio" : "Novo anúncio"} busy={save.isPending} close={() => setEditorOpen(false)}>
      {save.isError && <p role="alert">{save.error.message}</p>}
      <form className="stock-form automotive-arrival-form" onSubmit={event => { event.preventDefault(); save.mutate(); }}><fieldset><legend>Identificação</legend>
      <label className="field">Título do anúncio<input className="input" required maxLength={160} value={form.title} onChange={e => setForm(s => ({ ...s, title: e.target.value }))}/></label>
      <label className="field">Categoria (opcional)<select className="input" value={form.category} onChange={e => setForm(s => ({ ...s, category: e.target.value }))}><option value="">Não informada</option>{(categories.data??[]).map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
      <label className="field">Marca (opcional)<select className="input" value={form.brandId} onChange={e => setForm(s => ({ ...s, brandId: e.target.value, modelId: "" }))}><option value="">Ainda não confirmada</option>{(brands.data?.items??[]).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field">Modelo (opcional)<select className="input" value={form.modelId} disabled={!form.brandId} onChange={e => setForm(s => ({ ...s, modelId: e.target.value }))}><option value="">Ainda não confirmado</option>{(models.data?.items??[]).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </fieldset>
      <fieldset><legend>Previsão e informações comerciais</legend>
      <div className="stock-fields"><label className="field">Ano-modelo<input className="input" type="number" min="1886" max={new Date().getFullYear()+2} value={form.modelYear} onChange={e => setForm(s => ({ ...s, modelYear: e.target.value }))}/></label>
        <label className="field">Quilometragem<input className="input" type="number" min="0" value={form.mileage} onChange={e => setForm(s => ({ ...s, mileage: e.target.value }))}/></label>
        <label className="field">Previsão de chegada<input className="input" type="date" value={form.expectedOn} onChange={e => setForm(s => ({ ...s, expectedOn: e.target.value }))}/></label>
        <label className="field">Preço estimado (R$)<input className="input" inputMode="decimal" placeholder="Ex.: 89.900,00" value={form.price} onChange={e => setForm(s => ({ ...s, price: e.target.value }))}/></label></div>
      <label className="field">Descrição<textarea className="input" maxLength={5000} rows={4} value={form.description} onChange={e => setForm(s => ({ ...s, description: e.target.value }))}/></label>
      </fieldset>
      <fieldset><legend>Mídia e publicação</legend>
      <label className="field">Vídeos <select className="input" multiple value={form.videoIds} onChange={e => setForm(s => ({ ...s, videoIds: Array.from(e.target.selectedOptions, option => option.value) }))}>
        {(videos.data ?? []).filter(video => video.state === "ready").map(video => <option key={video.id} value={video.id}>{video.title}</option>)}</select></label>
      <label><input type="checkbox" checked={form.featured} onChange={e => setForm(s => ({ ...s, featured: e.target.checked }))}/> Destacar na página inicial</label>
      <label><input type="checkbox" checked={form.published} onChange={e => setForm(s => ({ ...s, published: e.target.checked }))}/> Publicar anúncio</label>
      {form.id && <Button onClick={() => setEditorOpen(false)}>Cancelar edição</Button>}
      <Button type="submit" className="primary" disabled={save.isPending || !form.title.trim()}>{save.isPending ? "Salvando…" : "Salvar anúncio"}</Button>
    </fieldset></form></Modal>}
    {notice && <p role="status">{notice}</p>}{convert.isError && <p role="alert">{convert.error.message}</p>}
    {query.isPending ? <Loading>Carregando anúncios…</Loading> : query.isError ? <p role="alert">Não foi possível carregar os anúncios.</p> : query.data.length === 0 ? <p>Nenhuma chegada cadastrada.</p> :
      <section className="commercial-cards">{query.data.map(item => <article className="stock-card" key={item.id}><span className="stock-badge">{item.archived ? "Arquivado" : item.published ? "Publicado" : "Rascunho"}</span>
        <h2>{item.title}</h2><p>{[item.brand,item.model,item.modelYear].filter(Boolean).join(" · ") || "Detalhes ainda não confirmados"}</p>
        {item.expectedOn && <p>Previsão: {new Date(`${item.expectedOn}T12:00:00`).toLocaleDateString("pt-BR")}</p>}{item.priceCents !== null && <p>Estimativa: {(item.priceCents / 100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</p>}
        {item.convertedVehicleId && <p>Convertido em veículo: <a href={`/automotive/vehicles/${item.convertedVehicleId}`}>abrir estoque</a></p>}
        <div className="stock-actions">{canManage && <Button className="secondary" onClick={() => edit(item)}>Editar</Button>}
          {allowed("leads.read") && <Link className="button" to={`/automotive/leads?chegada=${item.id}`}>Ver interessados</Link>}
          {canManage && !item.convertedVehicleId && <Button className="secondary" onClick={() => convert.mutate(item)}>Converter em veículo rascunho</Button>}
          {canManage && !item.archived && <Button className="secondary" onClick={() => { if (window.confirm(`Arquivar “${item.title}”?`)) archive.mutate(item); }}>Arquivar</Button>}
          {!item.archived && <a className="button" href={`/o-que-vem-por-ai/#${item.id}`} target="_blank" rel="noopener noreferrer">Prévia pública ↗</a>}</div>
      </article>)}</section>}
    {form.id && <ArrivalPhotoManager organizationId={organization.id} arrivalId={form.id} user={user} canManage={canManage} converted={Boolean(query.data?.find(item=>item.id===form.id)?.convertedVehicleId)} />}
  </main>;
}

function ArrivalPhotoManager({organizationId,arrivalId,user,canManage,converted}:{organizationId:string;arrivalId:string;user:Identity;canManage:boolean;converted:boolean}) {
  const root=`/admin/automotive/${encodeURIComponent(organizationId)}/arrivals/${arrivalId}/photos`,cache=useQueryClient(),key=["arrival-photos",organizationId,arrivalId];
  const [alt,setAlt]=useState(""),[file,setFile]=useState<File|null>(null),[authorized,setAuthorized]=useState(false),[notice,setNotice]=useState("");
  const photosSchema=z.object({id:z.string(),displayOrder:z.number(),alt:z.string(),width:z.number(),height:z.number(),variants:z.record(z.string(),z.object({src:z.string(),width:z.number(),height:z.number()}))});
  const photos=useQuery({queryKey:key,queryFn:async({signal})=>photosSchema.array().parse((await(await adminRequest(root,{signal})).json()).items)});
  const refresh=()=>cache.invalidateQueries({queryKey:key});
  const upload=useMutation({mutationFn:async()=>{if(!file||!alt.trim()||!authorized)throw new Error("Informe texto alternativo e autorização.");
    const query=new URLSearchParams({alt:alt.trim(),authorized:"true"}),data=new FormData();data.append("photo",file);
    const response=await adminRequest(`${root}?${query}`,{method:"POST",headers:{"X-CSRF-Token":user.csrf},body:data});const result=await response.json();if(!response.ok)throw new Error(result.erro||"Falha no envio da foto.");return result;},onSuccess:async()=>{setFile(null);setAlt("");setAuthorized(false);setNotice("Foto otimizada e adicionada.");await refresh();}});
  const remove=useMutation({mutationFn:async(id:string)=>{const response=await adminRequest(`${root}/${id}`,{method:"DELETE",headers:{"X-CSRF-Token":user.csrf}});const result=await response.json();if(!response.ok)throw new Error(result.erro||"Falha ao remover foto.");},onSuccess:refresh});
  const reorder=useMutation({mutationFn:async(ids:string[])=>{const response=await adminRequest(`${root}/order`,{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify({ids})});const result=await response.json();if(!response.ok)throw new Error(result.erro||"Falha ao ordenar fotos.");},onSuccess:refresh});
  return <section className="stock-form"><h2>Fotos do anúncio</h2><p>JPEG, PNG ou WebP até 12 MiB; as fotos autorizadas serão reutilizadas na galeria ao converter em veículo.</p>
    {photos.isPending?<Loading>Carregando fotos…</Loading>:photos.isError?<p role="alert">Não foi possível carregar fotos.</p>:<div className="commercial-cards">{photos.data.map((photo,index)=><article className="stock-card" key={photo.id}>
      <img src={photo.variants.medium?.src} alt={photo.alt} loading="lazy"/><p>{photo.width} × {photo.height} · posição {index+1}</p>
      {canManage&&!converted&&<div className="stock-actions"><Button className="secondary" disabled={!index||reorder.isPending} onClick={()=>{const ids=photos.data.map(p=>p.id);[ids[index-1],ids[index]]=[ids[index],ids[index-1]];reorder.mutate(ids);}}>↑</Button>
        <Button className="secondary" disabled={index===photos.data.length-1||reorder.isPending} onClick={()=>{const ids=photos.data.map(p=>p.id);[ids[index+1],ids[index]]=[ids[index],ids[index+1]];reorder.mutate(ids);}}>↓</Button>
        <Button className="secondary" onClick={()=>{if(window.confirm("Remover esta foto do anúncio?"))remove.mutate(photo.id);}}>Remover</Button></div>}
    </article>)}</div>}
    {canManage&&!converted&&<fieldset><legend>Adicionar foto</legend><label className="field">Texto alternativo<input className="input" maxLength={250} required value={alt} onChange={e=>setAlt(e.target.value)}/></label>
      <label className="field">Arquivo<input className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
      <label><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/> Confirmo que a foto pode ser publicada neste anúncio.</label>
      {notice&&<p role="status">{notice}</p>}{upload.isError&&<p role="alert">{upload.error.message}</p>}{remove.isError&&<p role="alert">{remove.error.message}</p>}
      <Button className="primary" disabled={!file||!alt.trim()||!authorized||upload.isPending} onClick={()=>upload.mutate()}>Enviar foto</Button></fieldset>}
    {converted&&<p>As fotos autorizadas estão vinculadas ao veículo; edite-as pela galeria do estoque.</p>}
  </section>;
}

export function VisitsPage({ user }: { user: Identity }) {
  const { organization, allowed, api } = useInventory();
  const root = `/admin/automotive/${encodeURIComponent(organization.id)}/visits`;
  const canManage = allowed("visits.manage"), cache = useQueryClient();
  const [view, setView] = useState<"day"|"week"|"month">("week"), [date, setDate] = useState(new Date().toISOString().slice(0,10));
  const current = new Date(`${date}T12:00:00-03:00`), from = new Date(current); from.setDate(current.getDate() - (view === "day" ? 0 : view === "week" ? (current.getDay()+6)%7 : current.getDate()-1));
  const to = new Date(from); to.setDate(from.getDate() + (view === "day" ? 1 : view === "week" ? 7 : new Date(current.getFullYear(),current.getMonth()+1,0).getDate()));
  const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const key = ["automotive-visits",organization.id,view,date];
  const query = useQuery({ queryKey: key, queryFn: async ({ signal }) => appointmentSchema.array().parse((await (await adminRequest(`${root}?${params}`,{signal})).json()).items) });
  const settingsKey = ["visit-settings",organization.id];
  const settings = useQuery({ queryKey: settingsKey, queryFn: async ({signal}) => visitSettingsSchema.parse(await (await adminRequest(`${root}/settings`,{signal})).json()) });
  const [schedule,setSchedule]=useState<VisitSettings|null>(null);
  useEffect(()=>{if(settings.data)setSchedule(settings.data);},[settings.data]);
  const [dateField,setDateField]=useState(""),[internalNotes,setInternalNotes]=useState<Record<string,string>>({}),[notice,setNotice]=useState("");
  const [manual,setManual]=useState({name:"",phone:"",email:"",purpose:"store",desiredAt:"",leadId:""});
  const leads=useQuery({queryKey:["visit-lead-options",organization.id],queryFn:({signal})=>api.leads({page:1,pageSize:50},signal),enabled:canManage});
  async function send(path:string, method:string, body:unknown){const response=await adminRequest(path,{method,headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.erro||"Falha na operação.");return data;}
  const update = useMutation({ mutationFn:({item,status,confirmedAt,notes}:{item:Appointment;status?:Appointment["status"];confirmedAt?:string|null;notes?:string|null})=>send(`${root}/${item.id}`,"PATCH",{
    revision:item.revision,...(status?{status}:{}),...(confirmedAt!==undefined?{confirmedAt}:{}),...(notes!==undefined?{internalNotes:notes}:{})}),onSuccess:async()=>{setNotice("Agendamento atualizado.");await cache.invalidateQueries({queryKey:["automotive-visits",organization.id]});} });
  const saveSettings=useMutation({mutationFn:()=>send(`${root}/settings`,"PUT",{
    revision:schedule?.revision??0,enabled:schedule?.enabled??false,weekdays:schedule?.weekdays??[],openingTime:schedule?.openingTime??"09:00",
    closingTime:schedule?.closingTime??"18:00",durationMinutes:schedule?.durationMinutes??60,noticeHours:schedule?.noticeHours??4,
    advanceDays:schedule?.advanceDays??60,capacity:schedule?.capacity??1,blockedDates:schedule?.blockedDates??[]}),onSuccess:async()=>{setNotice("Horários salvos.");await cache.invalidateQueries({queryKey:settingsKey});}});
  const createManual=useMutation({mutationFn:()=>send(root,"POST",{name:manual.name,phone:manual.phone,email:manual.email||null,purpose:manual.purpose,vehicleId:null,upcomingArrivalId:null,
    desiredAt:new Date(manual.desiredAt).toISOString(),observations:null,leadId:manual.leadId||null}),onSuccess:async()=>{setManual({name:"",phone:"",email:"",purpose:"store",desiredAt:"",leadId:""});setNotice("Visita adicionada e confirmada.");await cache.invalidateQueries({queryKey:["automotive-visits",organization.id]});}});
  const saveNotes=(event:FormEvent,item:Appointment)=>{event.preventDefault();update.mutate({item,notes:internalNotes[item.id]??item.internalNotes});};
  const days = useMemo(()=>{const map=new Map<string,Appointment[]>();for(const item of query.data??[]){const raw=item.confirmedAt??item.requestedAt;const key=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(raw));map.set(key,[...(map.get(key)??[]),item]);}return [...map.entries()].sort(([a],[b])=>a.localeCompare(b));},[query.data]);
  return <main className="stock-page"><header className="stock-header"><div><h1>Agendamentos</h1><p>Solicitações pendentes, visitas confirmadas e histórico comercial.</p></div></header>
    {schedule && canManage && <details className="stock-form stock-section automotive-disclosure"><summary>Configurar horários e disponibilidade</summary><fieldset><label><input type="checkbox" checked={schedule.enabled} onChange={e=>setSchedule(s=>s&&({...s,enabled:e.target.checked}))}/> Agendamento público habilitado</label>
      <p>Os horários usam o fuso America/Sao_Paulo. Solicitações permanecem pendentes até confirmação.</p>
      <label className="field">Dias da semana (1=segunda, 7=domingo)<input className="input" value={schedule.weekdays.join(",")} onChange={e=>setSchedule(s=>s&&({...s,weekdays:e.target.value.split(",").map(x=>Number(x.trim())).filter(x=>Number.isInteger(x)&&x>=1&&x<=7)}))}/></label>
      <div className="stock-fields"><label>Abertura <input type="time" value={schedule.openingTime} onChange={e=>setSchedule(s=>s&&({...s,openingTime:e.target.value}))}/></label><label>Fechamento <input type="time" value={schedule.closingTime} onChange={e=>setSchedule(s=>s&&({...s,closingTime:e.target.value}))}/></label>
      <label>Duração (min) <input type="number" min="15" max="240" step="15" value={schedule.durationMinutes} onChange={e=>setSchedule(s=>s&&({...s,durationMinutes:Number(e.target.value)}))}/></label><label>Antecedência mínima (h) <input type="number" min="0" max="720" value={schedule.noticeHours} onChange={e=>setSchedule(s=>s&&({...s,noticeHours:Number(e.target.value)}))}/></label>
      <label>Limite de antecedência (dias) <input type="number" min="1" max="365" value={schedule.advanceDays} onChange={e=>setSchedule(s=>s&&({...s,advanceDays:Number(e.target.value)}))}/></label><label>Vagas simultâneas <input type="number" min="1" max="50" value={schedule.capacity} onChange={e=>setSchedule(s=>s&&({...s,capacity:Number(e.target.value)}))}/></label></div>
      <label className="field">Datas bloqueadas (uma data ISO por linha)<textarea className="input" rows={4} value={schedule.blockedDates.join("\n")} onChange={e=>setSchedule(s=>s&&({...s,blockedDates:e.target.value.split(/\s+/).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x))}))}/></label>
      <Button className="secondary" disabled={saveSettings.isPending} onClick={()=>saveSettings.mutate()}>Salvar horários</Button>
    </fieldset></details>}
    {canManage&&<details className="stock-form stock-section automotive-disclosure"><summary>Adicionar visita manualmente</summary><form onSubmit={event=>{event.preventDefault();createManual.mutate();}}>
      <label className="field">Nome<input className="input" required maxLength={120} value={manual.name} onChange={e=>setManual(s=>({...s,name:e.target.value}))}/></label>
      <label className="field">Telefone<input className="input" required placeholder="(42) 99999-9999" value={manual.phone} onChange={e=>setManual(s=>({...s,phone:e.target.value}))}/></label>
      <label className="field">E-mail (opcional)<input className="input" type="email" value={manual.email} onChange={e=>setManual(s=>({...s,email:e.target.value}))}/></label>
      <label className="field">Interessado vinculado (opcional)<select className="input" value={manual.leadId} onChange={e=>setManual(s=>({...s,leadId:e.target.value}))}><option value="">Sem vínculo</option>{leads.data?.items.map(lead=><option key={lead.id} value={lead.id}>{lead.name} · {lead.phone}</option>)}</select></label>
      <label className="field">Motivo<select className="input" value={manual.purpose} onChange={e=>setManual(s=>({...s,purpose:e.target.value}))}>{Object.entries(purposes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="field">Data e horário<input className="input" type="datetime-local" required value={manual.desiredAt} onChange={e=>setManual(s=>({...s,desiredAt:e.target.value}))}/></label>
      {createManual.isError&&<p role="alert">{createManual.error.message}</p>}<Button type="submit" className="primary" disabled={createManual.isPending}>Criar e confirmar</Button>
    </form></details>}
    <section className="stock-form stock-section"><h2>Calendário</h2><div className="automotive-field-grid"><label className="field">Visualização<select value={view} onChange={e=>setView(e.target.value as typeof view)}><option value="day">Dia</option><option value="week">Semana</option><option value="month">Mês</option></select></label>
      <label className="field">Data<input type="date" value={date} onChange={e=>{if(e.target.value) setDate(e.target.value);}}/></label></div>
      <p>Pendentes: {(query.data??[]).filter(x=>x.status==="requested").length} · Hoje confirmadas: {(query.data??[]).filter(x=>["confirmed","rescheduled"].includes(x.status)&&new Date(x.confirmedAt??"").toLocaleDateString("sv-SE",{timeZone:"America/Sao_Paulo"})===new Date().toLocaleDateString("sv-SE",{timeZone:"America/Sao_Paulo"})).length} · Próximas: {(query.data??[]).filter(x=>["confirmed","rescheduled"].includes(x.status)).length}</p>
      {query.isPending?<Loading>Carregando agenda…</Loading>:query.isError?<p role="alert">Não foi possível carregar os agendamentos.</p>:days.length===0?<p>Nenhum agendamento neste período.</p>:days.map(([day,items])=><section key={day}><h3>{new Date(`${day}T12:00:00`).toLocaleDateString("pt-BR",{dateStyle:"full",timeZone:"America/Sao_Paulo"})}</h3>
        <div className="commercial-cards">{items.map(item=><article className="stock-card" key={item.id}><h4>{item.name}</h4>{item.selection.map(v=><p key={v.slug}>{v.slug} · {v.visit}</p>)}<div className="stock-badges"><span className="stock-badge">{labels[item.status]}</span><time dateTime={item.confirmedAt??item.requestedAt}>{dateTime(item.confirmedAt??item.requestedAt)}</time></div><p>{purposes[item.purpose]||item.purpose} · {item.arrivalTitle?`Em breve: ${item.arrivalTitle}`:[item.brand,item.model].filter(Boolean).join(" ")||"Visita geral"}</p>
          <p><a href={`https://wa.me/${item.phone.replace(/\D/g,"")}`} target="_blank" rel="noopener noreferrer">Conversar pelo WhatsApp ↗</a> {item.vehicleSlug&&<a href={`/veiculos/${item.vehicleSlug}/`} target="_blank" rel="noopener noreferrer">Abrir veículo ↗</a>} {item.leadId&&<a href={`/automotive/leads/${item.leadId}`}>Abrir interessado ↗</a>}</p>
          {canManage&&<div className="stock-actions">{item.status==="requested"&&<Button className="secondary" onClick={()=>update.mutate({item,status:"confirmed",confirmedAt:item.requestedAt})}>Confirmar pedido</Button>}
            {!["completed","cancelled","no_show"].includes(item.status)&&<><label>Reagendar para <input type="datetime-local" value={dateField} onChange={e=>setDateField(e.target.value)}/></label><Button className="secondary" disabled={!dateField} onClick={()=>update.mutate({item,status:"rescheduled",confirmedAt:new Date(dateField).toISOString()})}>Reagendar</Button>
              <Button className="secondary" onClick={()=>update.mutate({item,status:"cancelled"})}>Cancelar</Button></>}
            {["confirmed","rescheduled"].includes(item.status)&&<><Button className="secondary" onClick={()=>update.mutate({item,status:"completed"})}>Marcar realizado</Button><Button className="secondary" onClick={()=>update.mutate({item,status:"no_show"})}>Não compareceu</Button></>}
          </div>}
          {canManage&&<form onSubmit={event=>saveNotes(event,item)}><label className="field">Notas internas<textarea className="input" value={internalNotes[item.id]??item.internalNotes??""} onChange={e=>setInternalNotes(s=>({...s,[item.id]:e.target.value}))}/></label><Button type="submit" className="secondary">Salvar nota</Button></form>}
          <details><summary>Histórico ({item.events.length})</summary><ol>{item.events.map(e=><li key={String(e.id)}>{e.event} · {dateTime(e.createdAt)}</li>)}</ol></details>
        </article>)}</div></section>)}
    </section>
    {notice&&<p role="status">{notice}</p>}{update.isError&&<p role="alert">{update.error.message}</p>}{saveSettings.isError&&<p role="alert">{saveSettings.error.message}</p>}
  </main>;
}
