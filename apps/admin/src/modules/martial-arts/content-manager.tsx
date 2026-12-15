import { Modal } from "../../components/modal";
import { SchoolTable } from "./school-ui";
import {useState} from 'react';
import {useForm} from 'react-hook-form';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {Feedback,Loading,PageHeading} from '../../components/ui';
import {adminRequest,type Identity,type Organization} from '../../lib/auth-api';

const discipline=z.object({id:z.string(),revision:z.number(),name:z.string(),slug:z.string(),summary:z.string(),description:z.string(),history:z.string(),benefits:z.string(),audience:z.string(),displayOrder:z.number(),active:z.boolean(),published:z.boolean(),fixed:z.boolean(),official:z.boolean(),photoMediaId:z.string().nullable()});
const instructor=z.object({id:z.string(),revision:z.number(),name:z.string(),biography:z.string(),qualifications:z.string(),teachingTitle:z.string(),ranks:z.record(z.string(),z.string()),graduation:z.string(),phone:z.string().nullable(),email:z.string().nullable(),platformUserId:z.string().nullable(),active:z.boolean(),published:z.boolean(),disciplineIds:z.array(z.string()),photoMediaId:z.string().nullable()});
type Discipline=z.infer<typeof discipline>;type Instructor=z.infer<typeof instructor>;
function publishedSlug(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120).replace(/-+$/g, "");
}

const galleryChoices = z.array(z.object({id:z.uuid(),alt:z.string(),published:z.boolean()}));
function PublishedPhoto({ org, user, value, onChange }: {
  org: Organization; user: Identity; value: string | null; onChange: (value: string | null) => void;
}) {
  const root = `/admin/martial-arts/${org.id}/media`;
  const photos = useQuery({ queryKey: ["school",user.id,org.id,"published-photo-options"],
    queryFn: async ({signal}) => galleryChoices.parse(await (await adminRequest(root,{signal})).json()).filter(({published})=>published) });
  const options = photos.data ?? [];
  const selected = options.find(({id})=>id===value);
  return <div className="field">
    <label>Foto da galeria<select value={value ?? ""} onChange={(event)=>onChange(event.target.value || null)}
      disabled={photos.isPending || photos.isError}>
      <option value="">Sem foto</option>
      {value && !selected && <option value={value}>Foto atual indisponível</option>}
      {options.map(({id,alt})=><option key={id} value={id}>{alt}</option>)}
    </select></label>
    {selected && <img src={`${root}/${selected.id}/thumb`} alt={selected.alt} width={120} loading="lazy" />}
    {photos.isPending ? <small>Carregando galeria…</small> : photos.isError ? <small role="alert">Não foi possível carregar a galeria.</small> :
      !options.length && <small>Publique uma imagem na Galeria para selecioná-la aqui.</small>}
  </div>;
}

function DisciplineForm({org,user,initial,done,cancel}:{org:Organization;user:Identity;initial:Discipline|null;done:()=>Promise<void>;cancel:()=>void}){const [manualSlug,setManualSlug]=useState(Boolean(initial));const [message,setMessage]=useState(''),f=useForm({defaultValues:initial??{id:'',revision:0,name:'',slug:'',summary:'',description:'',history:'',benefits:'',audience:'',displayOrder:0,active:true,published:false,fixed:false,official:false,photoMediaId:null as string|null}});return <form className="stock-form" onSubmit={f.handleSubmit(async value=>{try{const payload:Record<string,unknown>={...value};delete payload.id;await adminRequest(`/admin/martial-arts/${org.id}/disciplines${initial?'/'+initial.id:''}`,{method:initial?'PUT':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({...payload,name:initial?.official?initial.name:value.name,slug:initial?.official?initial.slug:value.slug,active:initial?.official?true:value.active,revision:initial?.revision??0,photoMediaId:value.photoMediaId||null})});setMessage('Modalidade salva.');await done();}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível salvar. Atualize e tente novamente.');}})}><label>Nome *<input required maxLength={120} readOnly={Boolean(initial?.fixed)} placeholder={initial ? undefined : "Nome para exibição"} {...f.register('name',{onChange:(event)=>{if(!manualSlug)f.setValue('slug',publishedSlug(event.target.value),{shouldDirty:true});}})}/></label><label>Endereço público (slug) *<input required readOnly={Boolean(initial?.fixed)} placeholder="nome-da-modalidade" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} {...f.register('slug',{onChange:()=>setManualSlug(true)})}/>{!initial?.fixed&&<small>O nome sugere o endereço de novas modalidades. Use minúsculas, números e hífens se quiser editar.</small>}</label><label>Resumo<textarea placeholder="Apresentação curta da modalidade" maxLength={500} {...f.register('summary')}/></label><label>Descrição<textarea maxLength={8000} {...f.register('description')}/></label><label>História e filosofia<textarea maxLength={8000} {...f.register('history')}/></label><label>Benefícios<textarea maxLength={4000} {...f.register('benefits')}/></label><label>Público-alvo<textarea maxLength={1000} {...f.register('audience')}/></label><PublishedPhoto org={org} user={user} value={f.watch('photoMediaId')} onChange={(value)=>f.setValue('photoMediaId',value,{shouldDirty:true})}/><label>Ordem de exibição *<input required type="number" min="0" max="2147483647" {...f.register('displayOrder',{valueAsNumber:true})}/></label><label><input type="checkbox" disabled={Boolean(initial?.official)} {...f.register('active')}/> Ativa</label><label><input type="checkbox" {...f.register('published')}/> Publicada</label>{initial?.official&&<p>Modalidade oficial: nome fixo; descrição, história, fotos e publicação continuam editáveis.</p>}<p role="alert">{message}</p><div className="stock-actions"><button className="button" disabled={f.formState.isSubmitting}>{initial?'Salvar modalidade':'Criar modalidade'}</button><button type="button" onClick={cancel}>Cancelar</button></div></form>}
function InstructorForm({org,user,initial,done,cancel}:{org:Organization;user:Identity;initial:Instructor|null;done:()=>Promise<void>;cancel:()=>void}){const root=`/admin/martial-arts/${org.id}`,[message,setMessage]=useState(''),f=useForm({defaultValues:initial??{id:'',revision:0,name:'',biography:'',qualifications:'',teachingTitle:'',ranks:{} as Record<string,string>,graduation:'',phone:null as string|null,email:null as string|null,platformUserId:null as string|null,active:true,published:false,disciplineIds:[],photoMediaId:null as string|null}}),ds=useQuery({queryKey:['school',user.id,org.id,'disciplines'],queryFn:async({signal})=>z.array(z.object({id:z.string(),name:z.string(),active:z.boolean()})).parse(await(await adminRequest(root+'/disciplines',{signal})).json())}),us=useQuery({queryKey:['school',user.id,org.id,'instructor-users'],queryFn:async({signal})=>z.array(z.object({id:z.string(),name:z.string()})).parse(await(await adminRequest(root+'/instructor-users',{signal})).json())});if(ds.isPending||us.isPending)return <Loading>Carregando opções…</Loading>;if(ds.isError||us.isError)return <Feedback title="Opções indisponíveis" error/>;return <form className="stock-form" onSubmit={f.handleSubmit(async value=>{try{const payload:Record<string,unknown>={...value};delete payload.id;await adminRequest(`${root}/instructors${initial?'/'+initial.id:''}`,{method:initial?'PUT':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({...payload,revision:initial?.revision??0,phone:value.phone||null,email:value.email||null,platformUserId:value.platformUserId||null,photoMediaId:value.photoMediaId||null})});setMessage('Professor salvo.');await done();}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível salvar. Atualize e tente novamente.');}})}><label>Nome *<input required maxLength={120} placeholder={initial ? undefined : "Nome para exibição"} {...f.register('name')}/></label><label>Título ou função<input maxLength={100} {...f.register('teachingTitle')}/></label><label>Biografia<textarea placeholder="Apresentação pública do professor" maxLength={8000} {...f.register('biography')}/></label><label>Qualificações<textarea maxLength={4000} {...f.register('qualifications')}/></label><label>Graduação geral<input maxLength={1000} {...f.register('graduation')}/></label><label>Telefone privado<input type="tel" placeholder="(11) 99999-9999" maxLength={32} {...f.register('phone')}/></label><label>E-mail privado<input type="email" placeholder="professor@exemplo.com" maxLength={254} {...f.register('email')}/></label><PublishedPhoto org={org} user={user} value={f.watch('photoMediaId')} onChange={(value)=>f.setValue('photoMediaId',value,{shouldDirty:true})}/><label>Usuário autorizado<select {...f.register('platformUserId')}><option value="">Sem associação</option>{us.data.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><fieldset><legend>Modalidades ministradas</legend>{ds.data.filter(x=>x.active).map(x=><label key={x.id}><input type="checkbox" value={x.id} checked={f.watch('disciplineIds').includes(x.id)}
  onChange={event=>{
    const ids=f.getValues('disciplineIds');
    f.setValue('disciplineIds',event.target.checked?[...ids,x.id]:ids.filter(id=>id!==x.id),{shouldDirty:true});
  }}/>{x.name}</label>)}
{ds.data.filter(x=>x.active && f.watch('disciplineIds').includes(x.id)).map(x=>
  <label key={x.id}>Graduação em {x.name}<input maxLength={200} {...f.register(`ranks.${x.id}`)}/></label>
)}
{!!initial?.disciplineIds.some(id=>!ds.data.some(item=>item.id===id))&&<p>Vínculos históricos com modalidades arquivadas serão preservados.</p>}</fieldset><label><input type="checkbox" {...f.register('active')}/> Ativo</label><label><input type="checkbox" {...f.register('published')}/> Perfil público</label><p role="alert">{message}</p><div className="stock-actions"><button className="button" disabled={f.formState.isSubmitting}>{initial?'Salvar professor':'Criar professor'}</button><button type="button" onClick={cancel}>Cancelar</button></div></form>}
export function ContentManager({ org, user, kind }: {
  org: Organization; user: Identity; kind: "disciplines" | "instructors";
}) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const key = ["school", user.id, org.id, kind];
  const disciplines = kind === "disciplines";
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const data = await (await adminRequest(`/admin/martial-arts/${org.id}/${kind}`, { signal })).json();
      return disciplines ? z.array(discipline).parse(data) : z.array(instructor).parse(data);
    },
  });
  if (query.isPending) return <Loading>Carregando…</Loading>;
  if (query.isError) return <Feedback title="Conteúdo indisponível" error/>;
  const records = query.data;
  const current = records.find(item => item.id === selected);
  const manage = org.permissions.includes(`martial_arts.${kind}.manage`);
  const fixedSet = disciplines && (records as Discipline[]).some(item => item.fixed);
  function close() { setCreating(false); setSelected(null); }
  async function refresh() { await client.invalidateQueries({ queryKey: key }); close(); }
  const noun = disciplines ? "modalidade" : "professor";
  return <div className="school-page stock-page">
    <PageHeading title={disciplines ? "Modalidades" : "Professores"}
      description={disciplines ? "Informações e publicação das modalidades da escola." : "Equipe, qualificações e vínculos com as modalidades."}
      actions={manage && !fixedSet && <button className="button primary" type="button" onClick={() => setCreating(true)}>Adicionar {noun}</button>} />
    {manage && (creating || current) && <Modal drawer title={(creating ? "Adicionar " : "Editar ") + noun} close={close}>
      {disciplines
        ? <DisciplineForm key={current?.id} org={org} user={user} initial={(current as Discipline | undefined) ?? null} done={refresh} cancel={close} />
        : <InstructorForm key={current?.id} org={org} user={user} initial={(current as Instructor | undefined) ?? null} done={refresh} cancel={close} />}
    </Modal>}
    {records.length?<SchoolTable label={kind==='disciplines'?'Modalidades cadastradas':'Professores cadastrados'} columns={["Nome", "Situação", "Visibilidade", ...(manage ? ["Ações"] : [])]}>{records.map(item=><tr key={item.id}><td>{item.name}</td><td>{item.active?'Ativo':'Inativo'}</td><td>{item.published?'Publicado':'Não publicado'}</td>{manage&&<td>{fixedSet&&kind==='disciplines'&&!(item as Discipline).official?<span>Histórico preservado</span>:<button className="button" type="button" onClick={()=>setSelected(item.id)} aria-label={`Editar ${item.name}`}>Editar</button>}</td>}</tr>)}</SchoolTable>:<p>Nenhum registro cadastrado.</p>}
  </div>;
}
