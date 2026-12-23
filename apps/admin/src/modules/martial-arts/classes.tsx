import { Actions } from "./context";
import { Link, useParams } from "react-router-dom";
import { FormDialog, SchoolBack, SchoolSearch, SchoolTable } from "./school-ui";
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button, Feedback, Loading, PageHeading } from '../../components/ui';
import { ApiError, adminRequest, type Identity, type Organization } from '../../lib/auth-api';

const row = z.object({ id:z.string(), name:z.string(), disciplineId:z.string(), discipline:z.string(), capacity:z.number().nullable(), location:z.string().nullable(), active:z.boolean(), publicSchedule:z.boolean(), revision:z.number() });
const pageSchema = z.object({ items:z.array(row.extend({teachers:z.array(z.string()),studentCount:z.number(),times:z.array(z.object({weekday:z.number(),time:z.string(),end:z.string()}))})), page:z.number(), hasNext:z.boolean() });
const detailSchema = z.object({ ...row.shape, minAge:z.number().nullable(), maxAge:z.number().nullable(), experienceLevel:z.string().nullable(), sessions:z.array(z.object({id:z.string(),weekday:z.number(),startsAt:z.string(),endsAt:z.string()})), instructorIds:z.array(z.string()), instructors:z.array(z.object({id:z.uuid(),name:z.string()})),
  studentCount:z.number(), availablePlaces:z.number().nullable() });
const option = z.object({ id:z.string(), name:z.string(), active:z.boolean(), published:z.boolean(), revision:z.number() });
const weekdays = ['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
type Form = { name:string; disciplineId:string; minAge:number|null; maxAge:number|null; experienceLevel:string; capacity:number|null; location:string; active:boolean; publicSchedule:boolean; instructorIds:string[]; sessions:{id?:string;weekday:number;startsAt:string;endsAt:string}[] };
const blank:Form = {name:'',disciplineId:'',minAge:null,maxAge:null,experienceLevel:'',capacity:null,location:'',active:true,publicSchedule:false,instructorIds:[],sessions:[]};

function Editor({org,user,initial,onSaved,onCancel}:{org:Organization;user:Identity;initial:z.infer<typeof detailSchema>|null;onSaved:()=>Promise<unknown>;onCancel?:()=>void}) {
  const root=`/admin/martial-arts/${org.id}`, [notice,setNotice]=useState('');
  const disciplines=useQuery({queryKey:['school',user.id,org.id,'disciplines'],queryFn:async({signal})=>z.array(option).parse(await(await adminRequest(root+'/disciplines',{signal})).json())});
  const instructors=useQuery({queryKey:['school',user.id,org.id,'instructors'],queryFn:async({signal})=>z.array(option).parse(await(await adminRequest(root+'/instructors',{signal})).json())});
  const {register,control,handleSubmit,formState:{isSubmitting}}=useForm<Form>({defaultValues:initial ? {
    name:initial.name,disciplineId:initial.disciplineId,minAge:initial.minAge,maxAge:initial.maxAge,
    experienceLevel:initial.experienceLevel??'',capacity:initial.capacity,location:initial.location??'',
    active:initial.active,publicSchedule:initial.publicSchedule,instructorIds:initial.instructorIds,sessions:initial.sessions,
  } : blank});
  const schedule=useFieldArray({control,name:'sessions'});
  if(disciplines.isPending||instructors.isPending)return <Loading>Carregando opções…</Loading>;
  if(disciplines.isError||instructors.isError)return <Feedback title="Não foi possível carregar modalidades e professores" error/>;
  const currentDiscipline=initial?disciplines.data.find(item=>item.id===initial.disciplineId):undefined;
  const preserveLegacyDiscipline=Boolean(currentDiscipline&&!currentDiscipline.active);
  return <form className="stock-form" onSubmit={handleSubmit(async value=>{try{const response=await adminRequest(root+'/classes'+(initial?'/'+initial.id:''),{method:initial?'PUT':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({...value,disciplineId:preserveLegacyDiscipline&&initial?initial.disciplineId:value.disciplineId,sessions:value.sessions.map(({id,...session})=>id?{...session,id}:session),revision:initial?.revision??0,minAge:value.minAge==null||Number.isNaN(value.minAge)?null:value.minAge,maxAge:value.maxAge==null||Number.isNaN(value.maxAge)?null:value.maxAge,experienceLevel:value.experienceLevel||null,location:value.location||null})});const result=z.object({conflicts:z.array(z.object({name:z.string(),weekday:z.number()}))}).parse(await response.json());await onSaved();setNotice(result.conflicts.length?`Salvo. Conflitos para revisar: ${result.conflicts.map(item=>`${item.name} (${weekdays[item.weekday]})`).join(', ')}.`:'Alterações salvas.');}catch(error){setNotice(error instanceof Error?error.message:'Não foi possível salvar; recarregue para conferir a revisão.');}})}>
    {initial&&<h2>Editar turma</h2>}
    <label>Nome da turma *<input placeholder="Nome para identificar a turma" required maxLength={120} {...register('name')}/></label>
    <label>Modalidade *<select required disabled={preserveLegacyDiscipline} {...register('disciplineId')}><option value="">Selecione</option>{preserveLegacyDiscipline&&currentDiscipline&&<option value={currentDiscipline.id}>{currentDiscipline.name} · histórica, preservada</option>}{disciplines.data.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>Idade mínima<input type="number" min="0" max="130" {...register('minAge',{setValueAs:value=>value===''?null:Number(value)})}/></label>
    <label>Idade máxima<input type="number" min="0" max="130" {...register('maxAge',{setValueAs:value=>value===''?null:Number(value)})}/></label>
    <label>Nível de experiência<input maxLength={120} {...register('experienceLevel')}/></label>
    <label>Capacidade (opcional)<input type="number" min="1" max="10000" {...register('capacity',{setValueAs:value=>value==null||value===''?null:Number(value)})}/></label>
    <label>Local<input placeholder="Unidade ou sala, se aplicável" maxLength={300} {...register('location')}/></label>
    <fieldset><legend>Professores</legend>{instructors.data.filter(item=>item.active).map(item=><label key={item.id}><input type="checkbox" value={item.id} {...register('instructorIds')}/>{item.name}</label>)}</fieldset>
    <fieldset><legend>Horários semanais</legend>{schedule.fields.map((field,index)=><div className="stock-actions" key={field.id}><input type="hidden" {...register(`sessions.${index}.id`)}/><label>Dia<select {...register(`sessions.${index}.weekday`,{valueAsNumber:true})}>{weekdays.map((label,value)=><option key={value} value={value}>{label}</option>)}</select></label><label>Início *<input required type="time" {...register(`sessions.${index}.startsAt`)}/></label><label>Fim *<input required type="time" {...register(`sessions.${index}.endsAt`)}/></label><button type="button" onClick={()=>schedule.remove(index)}>Remover horário</button></div>)}<button type="button" onClick={()=>schedule.append({weekday:1,startsAt:'18:00',endsAt:'19:00'})}>Adicionar horário</button></fieldset>
    <label><input type="checkbox" {...register('publicSchedule')}/> Exibir horário no site público</label><label><input type="checkbox" {...register('active')}/> Turma ativa</label><p role="status">{notice}</p><div className="stock-actions"><button className="button" disabled={isSubmitting}>{initial?'Salvar alterações':'Criar turma'}</button>{onCancel&&<button type="button" onClick={onCancel}>Cancelar</button>}</div>
  </form>;
}

const classPath = "/martial-arts/classes";
const permissions = ["classes.read", "students.read", "enrollments.read"];
const peopleSchema = z.object({
  items: z.array(z.object({ id: z.uuid(), name: z.string(), assigned: z.boolean(),
    enrollmentStatus: z.enum(["active", "suspended"]).nullable(), studentStatus: z.enum(["active","inactive","suspended","former"]) })),
  hasNext: z.boolean(),
});

function ClassPeople({ org, user, klass, refresh }: {
  org: Organization; user: Identity; klass: z.infer<typeof detailSchema>; refresh: () => Promise<unknown>;
}) {
  const cache = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'members'|'eligible'>('members');
  const [message, setMessage] = useState("");
  const root = `/admin/martial-arts/${org.id}/classes/${klass.id}/students`;
  const key = ["school", user.id, org.id, "class-students", klass.id];
  const term = search.trim();
  const canManage = org.permissions.includes("martial_arts.enrollments.manage");
  const people = useQuery({queryKey:[...key,term,page], queryFn:async({signal})=>{
    const params = new URLSearchParams({page: String(page), mode: term ? "search" : view, search: term});
    return peopleSchema.parse(await (await adminRequest(`${root}?${params}`, {signal})).json());
  }});
  const mutate = useMutation({
    mutationFn: async ({ id, assigned }: { id: string; assigned: boolean }) => {
      await adminRequest(`${root}/${id}`, {method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify({assigned})});
      return assigned;
    },
    onSuccess: async (assigned) => {
      setMessage(assigned ? "Aluno vinculado à turma." : "Aluno removido da turma. A matrícula foi preservada.");
      if (!assigned) setPage(1);
      await Promise.all([cache.invalidateQueries({queryKey:key}),cache.invalidateQueries({queryKey:["school",user.id,org.id,"enrollments"]}),refresh()]);
    },
  });
  return <section className="stock-page" aria-label="Alunos da turma">
    <h2>Alunos da turma</h2>
    <div className="stock-actions"><Button aria-pressed={view==='members'} onClick={()=>{setView('members');setSearch('');setPage(1);}}>Alunos vinculados</Button>
      {canManage&&<Button aria-pressed={view==='eligible'} onClick={()=>{setView('eligible');setSearch('');setPage(1);}}>Alunos matriculados disponíveis</Button>}</div>
    <SchoolSearch value={search} onChange={(value)=>{setSearch(value);setPage(1);}} />
    <p>{term ? "Resultado da busca nesta escola" : view==='members' ? "Vínculos atuais da turma." : "Alunos ativos com matrícula nesta modalidade, ainda sem turma."}</p>
    {message && <p role="status">{message}</p>}
    {mutate.isError && <p className="error" role="alert">{mutate.error.message}</p>}
    {people.isPending ? <Loading>Carregando alunos…</Loading> : people.isError ? <Feedback title="Não foi possível carregar os alunos" error>
      <Button onClick={()=>void people.refetch()}>Tentar novamente</Button>
    </Feedback> : <>
      {people.data.items.length ? <SchoolTable label={view==='members'?"Vínculos com a turma":"Alunos matriculados disponíveis"} columns={["Aluno","Matrícula na modalidade","Vínculo",...(canManage?["Ações"]:[])]}>
        {people.data.items.map((row)=><tr key={row.id}><td>{org.permissions.includes("martial_arts.guardians.read")?<Link to={"/martial-arts/students/"+row.id}>{row.name}</Link>:row.name}</td>
          <td>{row.enrollmentStatus === "active" ? "Ativa" : row.enrollmentStatus === "suspended" ? "Suspensa" : "Sem matrícula ativa"}</td>
          <td>{row.assigned ? "Vinculado" : "Sem vínculo"}</td>
          {canManage && <td>{row.assigned ? <Button disabled={mutate.isPending} onClick={()=>{
            if (window.confirm(`Remover ${row.name} desta turma? A matrícula e o histórico serão preservados.`)) {
              setMessage(""); mutate.mutate({ id:row.id, assigned:false });
            }
          }}>Remover</Button> : !row.enrollmentStatus ? <Link className="button" to="/martial-arts/enrollments">Ir para matrículas</Link>
            : row.enrollmentStatus !== "active" || row.studentStatus !== "active" ? "Aluno ou matrícula inativa"
            : !klass.active ? "Turma inativa" : klass.availablePlaces === 0 ? "Turma lotada"
            : <Button disabled={mutate.isPending} onClick={()=>{setMessage("");mutate.mutate({id:row.id,assigned:true});}}>Adicionar</Button>}</td>}
        </tr>)}
      </SchoolTable> : <p>{term ? "Nenhum aluno encontrado." : "Nenhum aluno vinculado a esta turma."}</p>}
      <div className="stock-actions">
        <Button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</Button><span>Página {page}</span>
        <Button disabled={!people.data.hasNext} onClick={()=>setPage(page+1)}>Próxima</Button>
      </div>
    </>}
  </section>;
}

export function ClassesPage({ org, user }: { org: Organization; user: Identity }) {
  const { classId } = useParams();
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const root = `/admin/martial-arts/${org.id}`;
  const listKey = ["school",user.id,org.id,"classes"];
  const detailKey = ["school",user.id,org.id,"class",classId];
  const validId = z.uuid().safeParse(classId).success;
  const list = useQuery({queryKey:[...listKey,page,'cards'],enabled:!classId,
    queryFn:async({signal})=>pageSchema.parse(await (await adminRequest(`${root}/classes?page=${page}`,{signal})).json())});
  const detail = useQuery({queryKey:detailKey,enabled:validId,
    queryFn:async({signal})=>detailSchema.parse(await (await adminRequest(`${root}/classes/${classId}`,{signal})).json())});
  const refresh = () => Promise.all([client.invalidateQueries({queryKey:listKey}),client.invalidateQueries({queryKey:detailKey})]);
  if (classId) {
    const code = detail.error instanceof ApiError ? detail.error.status : null;
    return <div className="stock-page">
      <SchoolBack to={classPath}>Voltar às turmas</SchoolBack>
      {!validId || code===404 ? <Feedback title="Turma não encontrada" error />
        : code===401 || code===403 ? <Feedback title={code===403?"Acesso à turma negado":"Sessão expirada"} error />
        : detail.isError ? <Feedback title="Falha temporária ao carregar a turma" error><Button onClick={()=>void detail.refetch()}>Tentar novamente</Button></Feedback>
        : detail.isPending ? <Loading>Carregando turma…</Loading> : <>
          <PageHeading title={detail.data.name} description={detail.data.discipline + (detail.data.active ? " · Ativa" : " · Inativa")} />
          <Actions org={org} group={detail.data.id}/><section className="stock-section" aria-label="Resumo da turma">
            <dl className="stock-facts">
              <div><dt>Capacidade</dt><dd>{detail.data.capacity ?? 'Sem limite'}</dd></div>
              <div><dt>Alunos vinculados</dt><dd>{detail.data.studentCount}</dd></div>
              <div><dt>Vagas disponíveis</dt><dd>{detail.data.availablePlaces ?? 'Sem limite'}</dd></div>
              <div><dt>Professores</dt><dd>{detail.data.instructors.map(({name})=>name).join(", ") || "Nenhum professor atribuído"}</dd></div>
              <div><dt>Horários</dt><dd>{detail.data.sessions.length ? <ul>{detail.data.sessions.map(session=><li key={session.id}>
                {weekdays[session.weekday]} · {session.startsAt} às {session.endsAt}</li>)}</ul> : "Nenhum horário cadastrado"}</dd></div>
              <div><dt>Local</dt><dd>{detail.data.location || "—"}</dd></div>
            </dl>
          </section>
          {org.permissions.includes("martial_arts.classes.manage") && <FormDialog title="Editar turma">
            <Editor key={detail.data.revision} org={org} user={user} initial={detail.data} onSaved={refresh}/>
          </FormDialog>}
          {permissions.every((permission)=>org.permissions.includes("martial_arts."+permission)) &&
            <ClassPeople key={detail.data.id} org={org} user={user} klass={detail.data} refresh={refresh}/>}
        </>}
    </div>;
  }

  if(list.isPending)return <Loading>Carregando turmas…</Loading>;
  if(list.isError)return <Feedback title="Turmas indisponíveis" error><Button onClick={()=>void list.refetch()}>Tentar novamente</Button></Feedback>;
  return <div className="school-page stock-page"><PageHeading title="Turmas e horários" description="Grupos de treino e horários semanais cadastrados." />{org.permissions.includes('martial_arts.classes.manage')&&
    <FormDialog title="Adicionar turma"><Editor org={org} user={user} initial={null} onSaved={refresh}/></FormDialog>}
    {list.data.items.length ? <div className="school-tiles" aria-label="Turmas cadastradas">
    {list.data.items.map(item=><article key={item.id} className="stock-section">
      <small>{item.discipline} · {item.active?"Ativa":"Inativa"}</small>
      <h2>{item.name}</h2><strong>{item.studentCount} alunos{item.capacity!==null&&` · capacidade ${item.capacity}`}</strong>
      <p>{item.teachers.join(', ')||'Sem professor atribuído'}</p>
      {item.times.length?item.times.map(t=><p key={t.weekday+t.time}>{weekdays[t.weekday]} · {t.time} às {t.end}</p>):<p>Sem horário cadastrado</p>}
      <p>{item.location} {item.publicSchedule?' · Horário público':''}</p>
      <Link className="button" to={`${classPath}/${item.id}`} aria-label={`Abrir turma ${item.name}`}>Abrir turma</Link>
    </article>)}</div> : <p>Nenhuma turma cadastrada.</p>}
    <div className="stock-actions"><Button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</Button>
      <span>Página {page}</span><Button disabled={!list.data.hasNext} onClick={()=>setPage(page+1)}>Próxima</Button></div>
  </div>;
}
