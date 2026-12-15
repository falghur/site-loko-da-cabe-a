import { Modal } from "../../components/modal";
import { useStudentSearch } from "./student-search";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolStatus, SchoolTabPanel, SchoolTabs, SchoolTable } from "./school-ui";

const rootFor=(org:string)=>`/admin/martial-arts/${org}/portal-access`;
const settingsSchema=z.object({upcomingTuitionEnabled:z.boolean(),overdueTuitionEnabled:z.boolean(),paymentConfirmedEnabled:z.boolean(),graduationRecordedEnabled:z.boolean(),contractDecisionEnabled:z.boolean(),storePickupEnabled:z.boolean(),tuitionReminderDays:z.number(),revision:z.number()});
const optionsSchema=z.object({disciplines:z.array(z.object({id:z.string(),name:z.string()})),classes:z.array(z.object({id:z.string(),name:z.string()})),graduations:z.array(z.object({id:z.string(),name:z.string()})),students:z.array(z.object({id:z.string(),name:z.string()}))});
const announcementSchema=z.object({id:z.string(),title:z.string(),message:z.string(),state:z.enum(["draft","published","archived"]),startsAt:z.string(),expiresAt:z.string().nullable(),audience:z.object({studentIds:z.array(z.string()),disciplineId:z.string().nullable(),classId:z.string().nullable(),graduationId:z.string().nullable(),ageGroup:z.enum(["all","adult","child"]),includeGuardians:z.boolean()}),revision:z.number(),createdAt:z.string(),publishedAt:z.string().nullable()});
const listSchema=z.object({items:z.array(announcementSchema),settings:settingsSchema});
const previewSchema=z.object({students:z.array(z.object({id:z.string(),name:z.string()})),studentCount:z.number(),accountCount:z.number()});
type Announcement=z.infer<typeof announcementSchema>;

export function AnnouncementsPage({org,user}:{org:Organization;user:Identity}){
  const root=rootFor(org.id),client=useQueryClient(),key=["school",user.id,org.id,"announcements"];
  const studentSearch = useStudentSearch();
  const [editorOpen, setEditorOpen] = useState(false);
  const [activeTab,setActiveTab]=useState("announcements");
  const [editing,setEditing]=useState<Announcement|null>(null),[title,setTitle]=useState(""),[message,setMessage]=useState(""),[startsAt,setStartsAt]=useState(""),[expiresAt,setExpiresAt]=useState("");
  const [disciplineId,setDisciplineId]=useState(""),[classId,setClassId]=useState(""),[graduationId,setGraduationId]=useState(""),[ageGroup,setAgeGroup]=useState<"all"|"adult"|"child">("all"),[includeGuardians,setIncludeGuardians]=useState(false),[studentIds,setStudentIds]=useState<string[]>([]);
  const [preview,setPreview]=useState<z.infer<typeof previewSchema>|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const query=useQuery({queryKey:key,queryFn:async({signal})=>listSchema.parse(await(await adminRequest(`${root}/announcements`,{signal})).json())});
  const options=useQuery({queryKey:[...key,"options"],queryFn:async({signal})=>optionsSchema.parse(await(await adminRequest(`${root}/announcements/audience-options`,{signal})).json())});
  const settings=query.data?.settings;
  const [reminderDays,setReminderDays]=useState<number|null>(null),[settingDraft,setSettingDraft]=useState<Partial<z.infer<typeof settingsSchema>>>({});
  const currentDays=reminderDays??settings?.tuitionReminderDays??3;
  const audience=useMemo(()=>({studentIds,disciplineId:disciplineId||null,classId:classId||null,graduationId:graduationId||null,ageGroup,includeGuardians}),[studentIds,disciplineId,classId,graduationId,ageGroup,includeGuardians]);
  function clear(){setEditorOpen(false);studentSearch.reset();setEditing(null);setTitle("");setMessage("");setStartsAt("");setExpiresAt("");setDisciplineId("");setClassId("");setGraduationId("");setAgeGroup("all");setIncludeGuardians(false);setStudentIds([]);setPreview(null);}
  function edit(item:Announcement){setNotice("");setEditorOpen(true);studentSearch.reset();setEditing(item);setTitle(item.title);setMessage(item.message);setStartsAt(toLocal(item.startsAt));setExpiresAt(item.expiresAt?toLocal(item.expiresAt):"");setDisciplineId(item.audience.disciplineId??"");setClassId(item.audience.classId??"");setGraduationId(item.audience.graduationId??"");setAgeGroup(item.audience.ageGroup);setIncludeGuardians(item.audience.includeGuardians);setStudentIds(item.audience.studentIds);setPreview(null);setNotice("");}
  async function write(path:string,method:string,body:unknown){const response=await adminRequest(`${root}${path}`,{method,headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify(body)});const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data&&typeof data==="object"&&"erro" in data?String(data.erro):"Operação não concluída.");return data;}
  async function save(){setBusy(true);setNotice("");try{const body={title,message,startsAt:new Date(startsAt).toISOString(),expiresAt:expiresAt?new Date(expiresAt).toISOString():null,audience,revision:editing?.revision??0};await write(`/announcements${editing?`/${editing.id}`:""}`,editing?"PUT":"POST",body);setNotice("Rascunho salvo.");clear();await client.invalidateQueries({queryKey:key});}catch(error){setNotice(error instanceof Error?error.message:"Não foi possível salvar o anúncio.");}finally{setBusy(false);}}
  async function previewAudience(){setNotice("");try{const result=await write("/announcements/preview","POST",audience);setPreview(previewSchema.parse(result));}catch(error){setNotice(error instanceof Error?error.message:"Prévia indisponível.");}}
  async function action(item:Announcement,verb:"publish"|"archive"){setBusy(true);setNotice("");try{await write(`/announcements/${item.id}/${verb}`,"POST",{revision:item.revision});setNotice(verb==="publish"?"Anúncio publicado.":"Anúncio arquivado.");await client.invalidateQueries({queryKey:key});}catch(error){setNotice(error instanceof Error?error.message:"Não foi possível atualizar o anúncio.");}finally{setBusy(false);}}
  async function saveSettings(){if(!settings)return;setBusy(true);setNotice("");try{await write("/announcement-settings","PUT",{...settings,...settingDraft,tuitionReminderDays:currentDays});setNotice("Preferências de notificações salvas.");setReminderDays(null);setSettingDraft({});await client.invalidateQueries({queryKey:key});}catch(error){setNotice(error instanceof Error?error.message:"Não foi possível salvar as preferências.");}finally{setBusy(false);}}
  if(query.isPending||options.isPending)return <Loading>Carregando anúncios…</Loading>;
  if(query.isError||options.isError)return <Feedback title="Anúncios indisponíveis" error/>;
  const toggles:[[string,keyof typeof settingsSchema.shape],...Array<[string,keyof typeof settingsSchema.shape]>]=[
    ["Lembretes de mensalidade a vencer","upcomingTuitionEnabled"],["Avisos de mensalidade em atraso","overdueTuitionEnabled"],
    ["Confirmação de pagamento","paymentConfirmedEnabled"],["Graduação registrada","graduationRecordedEnabled"],
    ["Decisão de mudança contratual","contractDecisionEnabled"],["Pedido pronto para retirada","storePickupEnabled"]];
  return <section className="school-page stock-page school-communications-page">
    <PageHeading title="Avisos e notificações do portal" description="Gerencie comunicados e preferências das notificações internas da escola." />
    <SchoolTabs label="Comunicação do portal" idPrefix="school-announcements" active={activeTab} onChange={setActiveTab}
      items={[{id:"announcements",label:"Avisos",count:query.data.items.length},{id:"notifications",label:"Notificações"}]}/>
    <SchoolTabPanel id="school-announcements-panel-announcements" tabId="school-announcements-tab-announcements" active={activeTab==="announcements"}>
    <div><button className="button primary" onClick={() => { clear(); setNotice(""); setEditorOpen(true); }}>Novo anúncio</button></div>
    {editorOpen && <Modal drawer title={editing ? "Editar rascunho" : "Novo anúncio"} busy={busy} close={clear}>
    {notice && <p role="alert">{notice}</p>}
    <div className="stock-form"><fieldset className="school-form-section"><legend>Conteúdo e período</legend>
      <label>Título<input value={title} maxLength={160} required onChange={e=>setTitle(e.target.value)}/></label>
      <label>Mensagem<textarea value={message} maxLength={5000} required onChange={e=>setMessage(e.target.value)}/></label>
      <label>Publicar a partir de<input type="datetime-local" required value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label>
      <label>Expira em (opcional)<input type="datetime-local" value={expiresAt} onChange={e=>setExpiresAt(e.target.value)}/></label>
      </fieldset><fieldset className="school-form-section"><legend>Público-alvo (os filtros se combinam)</legend>
      <label>Modalidade<select value={disciplineId} onChange={e=>setDisciplineId(e.target.value)}><option value="">Todas</option>{options.data.disciplines.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Turma<select value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Todas</option>{options.data.classes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Graduação atual<select value={graduationId} onChange={e=>setGraduationId(e.target.value)}><option value="">Todas</option>{options.data.graduations.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Faixa etária<select value={ageGroup} onChange={e=>setAgeGroup(e.target.value as typeof ageGroup)}><option value="all">Todos</option><option value="adult">Adultos</option><option value="child">Crianças e adolescentes</option></select></label>
      {studentSearch.field()}<label>Alunos específicos<select multiple value={studentIds} onChange={e=>setStudentIds(studentSearch.merge(studentIds, e.currentTarget))}>{options.data.students.filter(x => studentSearch.matches(x.name)).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {studentIds.length > 0 && <div className="school-action-row">
            <small>{studentIds.length} selecionado(s), incluindo os que estão fora da busca.</small>
            <button type="button" className="button" onClick={() => setStudentIds([])}>Limpar seleção</button>
          </div>}
      <label><input type="checkbox" checked={includeGuardians} onChange={e=>setIncludeGuardians(e.target.checked)}/> Incluir responsáveis com acesso acadêmico autorizado</label>
      <div className="stock-actions"><button type="button" onClick={()=>void previewAudience()}>Pré-visualizar público</button>{preview&&<span>{preview.studentCount} alunos · {preview.accountCount} contas autorizadas</span>}</div>
      </fieldset>
      <div className="stock-actions"><button className="button" disabled={busy||!title.trim()||!message.trim()||!startsAt} onClick={()=>void save()}>Salvar rascunho</button>{editing&&<button type="button" onClick={clear}>Cancelar edição</button>}</div>
    </div></Modal>}
    <section className="school-panel"><h2>Anúncios</h2>{query.data.items.length?<SchoolTable label="Anúncios do portal" columns={["Título","Estado","Início","Expira","Ações"]}>{query.data.items.map(item=><tr key={item.id}><td>{item.title}</td><td><SchoolStatus tone={item.state==="published"?"positive":item.state==="draft"?"warning":"neutral"}>{({draft:"Rascunho",published:"Publicado",archived:"Arquivado"} as Record<string,string>)[item.state]}</SchoolStatus></td><td>{new Date(item.startsAt).toLocaleString("pt-BR")}</td><td>{item.expiresAt?new Date(item.expiresAt).toLocaleString("pt-BR"):"Sem expiração"}</td><td><div className="stock-actions">{item.state==="draft"&&<><button onClick={()=>edit(item)}>Editar</button><button className="button" disabled={busy} onClick={()=>void action(item,"publish")}>Publicar</button></>}{item.state!=="archived"&&<button disabled={busy} onClick={()=>void action(item,"archive")}>Arquivar</button>}</div></td></tr>)}</SchoolTable>:<p className="school-empty-state">Nenhum anúncio cadastrado.</p>}</section>
    </SchoolTabPanel>
    <SchoolTabPanel id="school-announcements-panel-notifications" tabId="school-announcements-tab-notifications" active={activeTab==="notifications"}>
    <section className="school-panel">
    <h2>Notificações automáticas</h2><p>São internas ao portal. Nenhum e-mail ou mensagem externa é enviado.</p>
    <div className="stock-form">{toggles.map(([label,settingKey])=><label key={settingKey}><input type="checkbox" checked={(settingDraft[settingKey]??settings?.[settingKey]) as boolean} onChange={event=>setSettingDraft(current=>({...current,[settingKey]:event.target.checked}))}/> {label}</label>)}
      <label>Antecedência dos lembretes de mensalidade (dias)<input type="number" min={0} max={30} value={currentDays} onChange={e=>setReminderDays(Number(e.target.value))}/></label>
      <button className="button" onClick={()=>void saveSettings()} disabled={busy}>Salvar preferências</button></div>
    </section>
    <section className="school-panel"><PushSettings org={org} user={user}/></section>
    </SchoolTabPanel>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
function toLocal(value:string){const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}

const pushLabels = {
  academic:"Atualizações acadêmicas",announcements:"Avisos da escola",financial:"Financeiro",
  achievements:"Conquistas",events:"Eventos e certificados",training:"Biblioteca de treinamento",
};
const pushSettingsSchema = z.object({ enabled:z.boolean(), categories:z.array(z.enum(pushLabelsKeys())) });
function pushLabelsKeys() {
  return Object.keys(pushLabels) as (keyof typeof pushLabels)[];
}

function PushSettings({org,user}:{org:Organization;user:Identity}) {
  const url = rootFor(org.id) + "/push-settings";
  const key = ["school",user.id,org.id,"push-settings"];
  const client = useQueryClient();
  const [draft,setDraft] = useState<z.infer<typeof pushSettingsSchema> | null>(null);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const query = useQuery({queryKey:key,queryFn:async()=>pushSettingsSchema.parse(await (await adminRequest(url)).json())});
  if (query.isPending) return <Loading>Carregando configurações de push…</Loading>;
  if (query.isError) return <Feedback title="Configurações de push indisponíveis" error/>;
  const settings = draft ?? query.data;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await adminRequest(url,{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify(settings)});
      client.setQueryData(key,pushSettingsSchema.parse(await response.json()));
      setDraft(null);
      setNotice("Configurações de push salvas.");
    } catch { setNotice("Não foi possível salvar as configurações de push."); }
    finally { setBusy(false); }
  }
  return <details className="stock-section">
    <summary>Notificações push</summary>
    <p><SchoolStatus tone={settings.enabled ? "warning" : "neutral"}>{settings.enabled ? "Push habilitado" : "Push desabilitado"}</SchoolStatus> A alteração das preferências não dispara notificações.</p>
    <form className="stock-form" onSubmit={save}>
      <label><input type="checkbox" checked={settings.enabled} onChange={event=>setDraft({...settings,enabled:event.target.checked})}/> Habilitar push para a escola</label>
      <fieldset><legend>Categorias disponíveis</legend>
        {pushLabelsKeys().map(category=><label key={category}><input type="checkbox"
          checked={settings.categories.includes(category)}
          onChange={event=>setDraft({...settings,categories:event.target.checked
            ? [...settings.categories,category] : settings.categories.filter(item=>item!==category)})}/>{pushLabels[category]}</label>)}
      </fieldset>
      <button className="button" disabled={busy}>Salvar configurações de push</button>
      <p role="status">{notice}</p>
    </form>
  </details>;
}
