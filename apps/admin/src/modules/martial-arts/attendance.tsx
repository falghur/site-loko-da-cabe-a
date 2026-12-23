import {AttendancePolicy} from "./attendance-policy";
import { useScope } from "./context";
import {schoolLinks} from './navigation';
import {Link} from 'react-router-dom';
import { useStudentSearch } from "./student-search";
import { FormDialog, SchoolTable, SchoolBack } from "./school-ui";
import {useEffect,useState} from 'react';
import {useForm} from 'react-hook-form';
import {useQuery,useQueries,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {Feedback,Loading,PageHeading} from '../../components/ui';
import {adminRequest,type Identity,type Organization} from '../../lib/auth-api';

const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const classes=z.object({items:z.array(z.object({id:z.string(),name:z.string(),active:z.boolean(),revision:z.number()})),hasNext:z.boolean(),page:z.number()});
const scheduleOptions=z.object({sessions:z.array(z.object({id:z.string(),weekday:z.number(),startsAt:z.string(),endsAt:z.string()})),instructors:z.array(z.object({id:z.string(),name:z.string()}))});
export const sessionPage=z.object({planned:z.array(z.object({classId:z.string(),className:z.string(),date:z.string(),startsAt:z.string(),endsAt:z.string()})).optional(),items:z.array(z.object({windowState:z.enum(['open','closed','closing','review']).nullish(),disciplineName:z.string().optional(),id:z.string(),classId:z.string(),className:z.string(),date:z.string(),startsAt:z.string(),endsAt:z.string(),status:z.enum(['scheduled','cancelled','rescheduled']),revision:z.number(),markedCount:z.number()})),limited:z.boolean()});
const classHistory=z.object({items:z.array(z.object({id:z.string(),classId:z.string(),className:z.string(),date:z.string(),startsAt:z.string(),endsAt:z.string(),status:z.enum(['scheduled','cancelled','rescheduled']),eligible:z.number(),missed:z.array(z.object({id:z.string(),name:z.string()})),extra:z.number(),replacements:z.number(),unmarked:z.number(),present:z.number(),late:z.number(),absent:z.number(),excused:z.number()})),limited:z.boolean(),summary:z.object({present:z.number(),late:z.number(),absent:z.number(),excused:z.number(),unmarked:z.number(),counted:z.number(),percentage:z.number().nullable()})});
const rosterSchema=z.object({session:z.object({id:z.string(),classId:z.string(),disciplineId:z.string(),date:z.string(),startsAt:z.string(),endsAt:z.string(),status:z.enum(['scheduled','cancelled','rescheduled']),revision:z.number(),substituteInstructorId:z.string().nullable(),note:z.string().nullable(),sourceWeeklySessionId:z.string().nullable(),occurrenceDate:z.string().nullable(),occurrenceWeekday:z.number().nullable(),occurrenceStartsAt:z.string().nullable(),occurrenceEndsAt:z.string().nullable()}),students:z.array(z.object({id:z.string(),fullName:z.string(),preferredName:z.string().nullable(),expected:z.boolean(),status:z.enum(['present','absent','excused','late']).nullable(),revision:z.number().nullable(),creditKind:z.enum(['regular','extra','replacement']),replacesSessionId:z.string().nullable(),replacementOptions:z.array(z.object({sessionId:z.string(),date:z.string(),startsAt:z.string(),className:z.string()}))}))});
const emergencyContactSchema=z.object({value:z.string().nullable(),revision:z.number()});
const states=[['present','Presente'],['late','Atrasado'],['absent','Ausente'],['excused','Justificado']] as const;

function AbsenceReview({items}:{items:z.infer<typeof classHistory>["items"]}){
 const [minimum,set]=useState(2);
 const missed=new Map<string,{name:string;days:string[]}>();
 for(const item of items)for(const person of item.missed){
   const row=missed.get(person.id)??{name:person.name,days:[] as string[]};
   row.days.push(item.date+" · "+item.startsAt);
   missed.set(person.id,row);
 }
 const rows=[...missed].filter(([,r])=>r.days.length>=minimum);
 return <section className="school-form-grid">
   <label>Faltas sem reposição no período<input type="number" min={1} max={200} value={minimum} onChange={e=>set(Math.min(200,Math.max(1,Math.floor(Number(e.target.value)))))}/></label>
   <div>{rows.length?rows.map(([id,row])=><details key={id}><summary>{row.name} · {row.days.length} faltas registradas</summary>{row.days.map(day=><p key={day}>{day}</p>)}</details>):<p>Ninguém atingiu o limite selecionado.</p>}</div>
 </section>
}

type SessionList=z.infer<typeof sessionPage>;
function sessionLabel(item:SessionList["items"][number]){
 if(item.status==="cancelled")return "Cancelada";
 const state=item.windowState&&({open:"Chamada aberta",closing:"Em encerramento",closed:"Encerrada",review:"Conferência manual"})[item.windowState];
 return [item.status==="rescheduled"?"Remarcada":null,state].filter(Boolean).join(" · ")||"Programada";
}
function FrequencyMap({sessions,root,scope,from,to}:{sessions:SessionList;root:string;scope:string[];from:string;to:string}){
 const [open,toggle]=useState(false),[dimension,group]=useState("className");
 const classes=[...new Set(sessions.items.map(s=>s.classId))];
 const names=new Map(sessions.items.map(s=>[s.classId,s.disciplineName]));
 const history=useQueries({queries:classes.map(id=>({
   queryKey:["school",...scope,"class-attendance-history",id,from,to],enabled:open,staleTime:30000,
   queryFn:async({signal}:{signal:AbortSignal})=>classHistory.parse(await(await adminRequest(root+"/classes/"+id+"/attendance/history?"+new URLSearchParams({from,to}),{signal})).json())
 }))});
 const groups=new Map<string,number[]>();
 for(const query of history)for(const session of query.data?.items??[]){
   if(session.status==="cancelled")continue;
   const label=dimension==="date"?session.date.slice(0,10).split("-").reverse().join("/"):dimension==="time"?session.startsAt:dimension==="discipline"?names.get(session.classId)??"Sem modalidade":session.className;
   const row=groups.get(label)??[0,0,0,0,0];
   groups.set(label,[session.eligible,session.present+session.late,session.absent,session.extra,session.replacements].map((v,i)=>v+row[i]));
 }
 return <details className="school-panel" onToggle={e=>toggle(e.currentTarget.open)}><summary>Mapa de frequência no período</summary>
  {open&&<><label>Agrupar por<select value={dimension} onChange={e=>group(e.target.value)}>
   <option value="className">Turma</option><option value="discipline">Modalidade</option><option value="date">Dia</option><option value="time">Horário</option>
  </select></label>
  {history.some(q=>q.isError)?<Feedback error title="Mapa indisponível"/>:history.some(q=>q.isPending)?<Loading>Consolidando chamadas…</Loading>:groups.size?
   <><p>Contagens por aula. Presenças incluem atrasos e créditos de reposição. Extras e reposições são exibidos separadamente.</p>
    {(sessions.limited||history.some(q=>q.data?.limited))&&<p role="status">Período limitado. Reduza o intervalo de datas para conferir todos os registros.</p>}
    <SchoolTable label="Mapa de frequência" columns={["Grupo","Esperados","Presenças","Faltas","Extras","Reposições"]}>
     {[...groups].map(([label,values])=><tr key={label}><td>{label}</td>{values.map((v,i)=><td key={i}>{v}</td>)}</tr>)}
    </SchoolTable></>:<p>Nenhuma aula no intervalo.</p>}</>}
 </details>;
}

function TeacherDesk({org,user,sessions,open}:{org:Organization;user:Identity;sessions:SessionList["items"];open:(id:string)=>void}){
 const root="/admin/martial-arts/"+org.id;
 const enabled=org.permissions.includes("martial_arts.graduation.manage")&&schoolLinks(org).some(l=>l.path.endsWith("/curricula"));
 const data=useQuery({enabled,queryKey:["teaching",org.id,user.id,today],queryFn:async({signal})=>z.object({
  pending:z.number(),developing:z.number(),trials:z.number().nullable(),materials:z.array(z.string())
 }).parse(await(await adminRequest(root+"/curricula/assessment/teaching",{signal})).json())});
 const groups=[...new Set(sessions.map(s=>s.classId))];
 const summaries=useQueries({queries:groups.map(id=>({
  queryKey:["school",user.id,org.id,"class-attendance-history",id,today,today],staleTime:30000,refetchInterval:30000,
  queryFn:async({signal}:{signal:AbortSignal})=>classHistory.parse(await(await adminRequest(root+"/classes/"+id+"/attendance/history?"+new URLSearchParams({from:today,to:today}),{signal})).json())
 }))});
 return <>
 <div className="stock-actions">{sessions.map(s=>{
  const totals=summaries[groups.indexOf(s.classId)]?.data?.items.find(item=>item.id===s.id);
  return <button key={s.id} onClick={()=>open(s.id)}>{s.startsAt} · {s.className} · {sessionLabel(s)} · {totals?`${totals.eligible} esperados · ${totals.present+totals.late} presentes · ${totals.unmarked} aguardando · ${totals.absent} faltas · ${totals.excused} justificadas`:s.markedCount+" registros"} →</button>
 })}</div>
 {enabled&&(data.isError?<p role="alert">Resumo de treinamento indisponível.</p>:data.isPending?<p role="status">Consultando treinamento…</p>:<>
  <p>Itens técnicos nas trilhas atuais · {data.data.pending} sem avaliação · {data.data.developing} em desenvolvimento</p>
  {data.data.trials!==null&&<p>Aulas experimentais agendadas para hoje · {data.data.trials}</p>}
  {!!data.data.materials.length&&<details><summary>Materiais recentes</summary><ul>{data.data.materials.map((title,i)=><li key={i}>{title}</li>)}</ul></details>}
 </>)}
 </>;
}

export function AttendancePage({org,user}:{org:Organization;user:Identity}){
 const root=`/admin/martial-arts/${org.id}`,client=useQueryClient(),[view,setView]=useState('Aulas do dia'),[from,setFrom]=useState(today),[to,setTo]=useState(today),[selected,setSelected]=useState<string|null>(null),[historyClass,setHistoryClass]=useState(useScope().classId),[notice,setNotice]=useState('');
 const listKey=['school',user.id,org.id,'sessions',from,to],q=useQuery({queryKey:listKey,refetchInterval:view==="Aulas do dia"?30000:false,queryFn:async({signal})=>sessionPage.parse(await(await adminRequest(`${root}/sessions?${new URLSearchParams({from,to})}`,{signal})).json())});
 const roster=useQuery({queryKey:['school',user.id,org.id,'attendance-roster',selected],enabled:!!selected,refetchInterval:30000,queryFn:async({signal})=>rosterSchema.parse(await(await adminRequest(`${root}/sessions/${selected}/attendance`,{signal})).json())});
 const history=useQuery({queryKey:['school',user.id,org.id,'class-attendance-history',historyClass,from,to],enabled:!!historyClass,queryFn:async({signal})=>classHistory.parse(await(await adminRequest(`${root}/classes/${historyClass}/attendance/history?${new URLSearchParams({from,to})}`,{signal})).json())});
 const editable=org.permissions.includes('martial_arts.attendance.manage')||org.permissions.includes('martial_arts.attendance.assigned.manage'),fullEditable=org.permissions.includes('martial_arts.attendance.manage');
 const canReadEmergency=(org.permissions.includes('martial_arts.students.read')&&org.permissions.includes('martial_arts.guardians.read'))||org.permissions.includes('martial_arts.attendance.assigned.read');
 async function mark(studentId:string,status:string|null,revision:number|null,creditKind:'regular'|'extra'|'replacement',replacesSessionId:string|null){if(!selected||!status)return;try{await adminRequest(`${root}/sessions/${selected}/attendance`,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({studentId,status,revision:revision??0,creditKind,replacesSessionId})});setNotice('Presença atualizada.');await client.invalidateQueries({queryKey:['school',user.id,org.id,'attendance-roster',selected]});await client.invalidateQueries({queryKey:['school',user.id,org.id,'sessions']});await client.invalidateQueries({queryKey:['school',user.id,org.id,'class-attendance-history']});}catch(error){setNotice(error instanceof Error?error.message:'Não foi possível registrar a presença. Atualize e tente novamente.');}}
 if(q.isPending)return <Loading>Carregando sessões…</Loading>;if(q.isError)return <Feedback title="Sessões indisponíveis" error/>;
 const visibleSessions=historyClass?q.data.items.filter(item=>item.classId===historyClass):q.data.items;
 const classesInRange=[...new Map(q.data.items.map(item=>[item.classId,{id:item.classId,name:item.className}])).values()];
 return <div className="school-page stock-page attendance-reference"><PageHeading title="Presenças" description="Consulte as sessões e registre a chamada por turma."/><p role="status">{notice}</p>
 <div className="stock-actions">{["Aulas do dia","Histórico","Frequência"].map(name=><button type="button" className={view===name?"button primary":"button"} key={name} aria-pressed={view===name} onClick={()=>{
 setSelected(null);setView(name);setFrom(name==="Aulas do dia"?today:today.slice(0,7)+"-01");setTo(today)
 }}>{name}</button>)}</div>
 {fullEditable&&org.permissions.includes("martial_arts.classes.manage")&&<AttendancePolicy org={org} user={user}/>}
 {view!=="Aulas do dia"&&<div className="school-panel school-form-grid"><label>De<input type="date" value={from} onChange={event=>{if(event.target.value)setFrom(event.target.value);}}/></label><label>Até<input type="date" value={to} onChange={event=>{if(event.target.value)setTo(event.target.value);}}/></label><label>Turma no período<select value={historyClass} onChange={event=>{setSelected(null);setHistoryClass(event.target.value);}}><option value="">Todas as turmas</option>{classesInRange.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>}
 {view==="Aulas do dia"&&<section className="school-panel"><h2>Central do professor</h2>
 {q.data.planned?.filter(s=>!historyClass||historyClass===s.classId).map(s=><p key={s.classId+s.startsAt}>{s.startsAt}–{s.endsAt} · {s.className} · Sem chamada aberta</p>)}
 <div className="stock-actions">
 {schoolLinks(org).filter(l=>["curricula","academic-assessments","exams","inquiries","training-library"].includes(l.path.split("/").pop()??"")).map(l=><Link key={l.path} to={l.path}>{l.name}</Link>)}</div>
 <TeacherDesk org={org} user={user} sessions={visibleSessions.filter(s=>s.date===today&&s.status!=="cancelled")} open={setSelected}/>
 </section>}
 {view==="Frequência"&&!historyClass&&<FrequencyMap sessions={q.data} root={root} scope={[user.id,org.id]} from={from} to={to}/>}
 {view==="Frequência"&&historyClass && <details open className="school-panel"><summary>Histórico da turma selecionada · Mapa de frequência</summary>{historyClass&&(history.isPending?<Loading>Carregando histórico da turma…</Loading>:history.isError?<Feedback title="Histórico da turma indisponível" error/>:history.data.items.length?<><AbsenceReview items={history.data.items}/><p>Presenças registradas: {history.data.summary.percentage===null?'—':`${history.data.summary.percentage}%`} · presentes {history.data.summary.present} · atrasos {history.data.summary.late} · ausências {history.data.summary.absent} · justificadas {history.data.summary.excused} · sem registro {history.data.summary.unmarked}</p><ul>{history.data.items.map(item=><li key={item.id}><button type="button" onClick={()=>setSelected(item.id)}>{item.date} · {item.startsAt} · {item.status==='scheduled'?'Realizada/programada':item.status==='cancelled'?'Cancelada':'Remarcada'}</button>{item.status!=='cancelled'&&<span> · esperados {item.eligible}, extras {item.extra}, reposições realizadas {item.replacements}, presenças creditadas {item.present}, atrasos {item.late}, ausências {item.absent}, justificadas {item.excused}, sem registro {item.unmarked}</span>}</li>)}</ul>{history.data.limited&&<p>Exibindo até 200 sessões; reduza o intervalo para consultar as demais.</p>}</>:<p>Nenhuma sessão desta turma no período.</p>)}</details>}
 {!selected&&org.permissions.includes('martial_arts.classes.manage')&&<NewSession org={org} user={user} refresh={()=>client.invalidateQueries({queryKey:['school',user.id,org.id,'sessions']})} onCreated={id=>setSelected(id)}/>}
 {selected&&<SchoolBack onClick={()=>setSelected(null)}>Voltar às sessões</SchoolBack>}{selected?(roster.isPending?<Loading>Carregando lista da turma…</Loading>:roster.isError?<Feedback title="Lista de presença indisponível" error/>:<><h2>{roster.data.session.date} · {roster.data.session.startsAt} · {roster.data.session.status==='scheduled'?'Sessão programada':roster.data.session.status==='cancelled'?'Sessão cancelada':'Sessão remarcada'}</h2>{org.permissions.includes('martial_arts.classes.manage')&&<EditSession key={`${roster.data.session.id}:${roster.data.session.revision}`} org={org} user={user} session={roster.data.session} refresh={async()=>{await client.invalidateQueries({queryKey:['school',user.id,org.id,'attendance-roster',selected]});await client.invalidateQueries({queryKey:['school',user.id,org.id,'sessions']});setNotice('Sessão atualizada.');}}/>}<AttendanceRoster org={org} user={user} canReadEmergency={canReadEmergency} students={roster.data.students} editable={editable && roster.data.session.status!=='cancelled'} fullEditable={fullEditable} onSave={mark}/></>):visibleSessions.length?<SchoolTable label="Sessões de presença" columns={["Data","Início","Turma","Marcações","Situação","Ações"]}>{visibleSessions.map(item=><tr key={item.id}><td>{item.date.split("-").reverse().join("/")}</td><td>{item.startsAt}</td><td>{item.className}</td><td>{item.markedCount}</td><td>{sessionLabel(item)}</td><td><button className="button" type="button" onClick={()=>setSelected(item.id)}>Abrir sessão</button></td></tr>)}</SchoolTable>:<p>Nenhuma sessão registrada no período.</p>}
 {q.data.limited&&<p>Exibindo as 200 sessões mais recentes do período. Reduza o intervalo para consultar as demais.</p>}</div>;
}

type RosterStudent=z.infer<typeof rosterSchema>['students'][number];
function AttendanceRoster({students, org, user, canReadEmergency, ...rowProps}: Omit<Parameters<typeof AttendanceStudentRow>[0], 'student'|'org'|'user'|'canReadEmergency'> & {students: RosterStudent[];org:Organization;user:Identity;canReadEmergency:boolean}) {
 const studentSearch = useStudentSearch();
  const expected = students.filter(student => student.expected);
 const optional = students.filter(student => !student.expected && (student.status || rowProps.fullEditable));
 return <>
  {studentSearch.field()}<h3>Alunos esperados</h3>
  {expected.length ? <ul className="school-attendance-roster">{expected.filter(student => studentSearch.matches(student.fullName) || studentSearch.matches(student.preferredName ?? "")).map(student => <AttendanceStudentRow key={student.id} student={student} org={org} user={user} canReadEmergency={canReadEmergency} {...rowProps}/>)}</ul>
   : <p>Nenhum aluno esperado neste horário.</p>}
  {optional.length > 0 && <><h3>Fora do horário contratado</h3><ul className="school-attendance-roster">{optional.filter(student => studentSearch.matches(student.fullName) || studentSearch.matches(student.preferredName ?? "")).map(student =>
   <AttendanceStudentRow key={student.id} student={student} org={org} user={user} canReadEmergency={canReadEmergency} {...rowProps}/>)}</ul></>}
 </>;
}
function AttendanceStudentRow({student,editable,fullEditable,onSave,org,user,canReadEmergency}:{student:RosterStudent;editable:boolean;fullEditable:boolean;onSave:(id:string,status:string|null,revision:number|null,kind:'regular'|'extra'|'replacement',replacement:string|null)=>Promise<void>;org:Organization;user:Identity;canReadEmergency:boolean}){
 const [kind,setKind]=useState(student.creditKind),[replacement,setReplacement]=useState(student.replacesSessionId??'');
 useEffect(()=>{setKind(student.creditKind);setReplacement(student.replacesSessionId??'');},[student.revision,student.creditKind,student.replacesSessionId]);
 const statusLabel=states.find(([value])=>value===student.status)?.[1]??'Não registrada';
 return <li className="school-panel"><strong>{student.preferredName||student.fullName}</strong>{!student.expected&&<span> · Fora do horário contratado</span>}{canReadEmergency&&<EmergencyContact org={org} user={user} studentId={student.id}/ >}{editable?<>
  <label>Situação<select aria-label={`Presença de ${student.fullName}`} value={student.status??''} disabled={kind==='replacement'&&!replacement||(!fullEditable&&kind!=='regular')} onChange={event=>{const status=event.target.value||null;if(status)void onSave(student.id,status,student.revision,kind,kind==='replacement'?replacement||null:null);}}><option value="">Não registrada</option>{states.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  <label>Tipo<select aria-label={`Tipo de presença de ${student.fullName}`} value={kind} disabled={!fullEditable} onChange={event=>{const next=event.target.value as typeof kind;setKind(next);if(student.status&&next!=='replacement')void onSave(student.id,student.status,student.revision,next,null);}}><option value="regular" disabled={!student.expected}>Aula contratada</option><option value="extra">Aula extra (fora do percentual)</option><option value="replacement">Reposição de falta</option></select></label>
  {kind==='replacement'&&<label>Aula contratada substituída<select aria-label={`Aula substituída de ${student.fullName}`} value={replacement} disabled={!fullEditable} required onChange={event=>{const target=event.target.value;setReplacement(target);if(student.status&&target)void onSave(student.id,student.status,student.revision,'replacement',target);}}><option value="">Selecione uma falta anterior</option>{student.replacementOptions.map(option=><option key={option.sessionId} value={option.sessionId}>{option.date} · {option.startsAt} · {option.className}</option>)}</select></label>}
  {!fullEditable&&kind==='regular'&&<span>Apenas um gestor geral pode lançar aula extra ou reposição.</span>}
 </>:<span> · {statusLabel} · {student.creditKind==='extra'?'aula extra':student.creditKind==='replacement'?'reposição':'aula contratada'}</span>}</li>;
}

function EmergencyContact({org,user,studentId}:{org:Organization;user:Identity;studentId:string}){
 const [open,setOpen]=useState(false),client=useQueryClient(),key=['school',user.id,org.id,'emergency-contact',studentId];
 const query=useQuery({queryKey:key,enabled:open,gcTime:0,queryFn:async({signal})=>emergencyContactSchema.parse(await(await adminRequest(`/admin/martial-arts/${org.id}/students/${studentId}/emergency-contact`,{signal})).json())});
 function toggle(){if(open)client.removeQueries({queryKey:key,exact:true});setOpen(value=>!value);}
 return <div><button type="button" className="button" aria-expanded={open} onClick={toggle}>{open?'Ocultar contato de emergência':'Contato de emergência'}</button>{open&&(query.isPending?<p role="status">Carregando contato…</p>:query.isError?<p role="alert">Contato de emergência indisponível.</p>:<p><strong>Contato:</strong> {query.data.value||'Não informado.'}</p>)}</div>;
}

type SessionDetail=z.infer<typeof rosterSchema>['session'];
function EditSession({org,user,session,refresh}:{org:Organization;user:Identity;session:SessionDetail;refresh:()=>Promise<void>}){
 const root=`/admin/martial-arts/${org.id}`,type=session.sourceWeeklySessionId?(session.status==='cancelled'?'cancelled':session.status==='rescheduled'?'rescheduled':session.substituteInstructorId?'substitute':'rescheduled'):'none';
 const form=useForm<{exceptionType:'none'|'cancelled'|'rescheduled'|'substitute';date:string;startsAt:string;endsAt:string;sourceWeeklySessionId:string;occurrenceDate:string;substituteInstructorId:string;note:string}>({defaultValues:{exceptionType:type,date:session.date,startsAt:session.startsAt,endsAt:session.endsAt,sourceWeeklySessionId:session.sourceWeeklySessionId??'',occurrenceDate:session.occurrenceDate??session.date,substituteInstructorId:session.substituteInstructorId??'',note:session.note??''}}),exceptionType=form.watch('exceptionType'),classId=session.classId;
 const options=useQuery({queryKey:['school',user.id,org.id,'schedule-options',classId],queryFn:async({signal})=>scheduleOptions.parse(await(await adminRequest(`${root}/classes/${classId}/schedule-options`,{signal})).json())});
 return <FormDialog title="Editar sessão ou exceção">{options.isPending?<Loading>Carregando horários da turma…</Loading>:options.isError?<Feedback title="Horários da turma indisponíveis" error/>:<form className="stock-form" onSubmit={form.handleSubmit(async value=>{try{const source=options.data.sessions.find(item=>item.id===value.sourceWeeklySessionId);const exception=value.exceptionType!=='none',cancelled=value.exceptionType==='cancelled';await adminRequest(`${root}/sessions/${session.id}`,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({classId,date:cancelled?value.occurrenceDate:value.date,startsAt:cancelled?(source?.startsAt??value.startsAt):value.startsAt,endsAt:cancelled?(source?.endsAt??value.endsAt):value.endsAt,status:cancelled?'cancelled':value.exceptionType==='rescheduled'?'rescheduled':'scheduled',substituteInstructorId:value.exceptionType==='substitute'?value.substituteInstructorId||null:null,note:value.note||null,sourceWeeklySessionId:exception?value.sourceWeeklySessionId:null,occurrenceDate:exception?value.occurrenceDate:null,revision:session.revision})});await refresh();}catch(error){form.setError('root',{message:error instanceof Error?error.message:'Não foi possível atualizar; recarregue para conferir a revisão.'});}})}><p>Os dados do horário original permanecem vinculados à exceção.</p><label>Tipo de registro<select {...form.register('exceptionType')}><option value="none">Sessão avulsa</option><option value="cancelled">Cancelar horário semanal</option><option value="rescheduled">Remarcar horário semanal</option><option value="substitute">Registrar professor substituto</option></select></label>{exceptionType!=='none'&&<><label>Horário semanal<select required {...form.register('sourceWeeklySessionId')}><option value="">Selecione</option>{options.data.sessions.map(item=><option key={item.id} value={item.id}>{['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][item.weekday]} · {item.startsAt}–{item.endsAt}</option>)}</select></label><label>Data da ocorrência original<input type="date" required {...form.register('occurrenceDate')}/></label></>}{exceptionType==='cancelled'?<p>A ocorrência cancelada mantém a data e o horário originais.</p>:<><label>{exceptionType==='rescheduled'?'Nova data':'Data da sessão'}<input type="date" required {...form.register('date')}/></label><label>Início<input type="time" required {...form.register('startsAt')}/></label><label>Fim<input type="time" required {...form.register('endsAt')}/></label></>}{exceptionType==='substitute'&&<label>Professor substituto<select {...form.register('substituteInstructorId')}><option value="">Selecione</option>{options.data.instructors.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}<label>Observação interna<textarea maxLength={1000} {...form.register('note')}/></label>{form.formState.errors.root&&<p role="alert">{form.formState.errors.root.message}</p>}<p role="status"/><button className="button" disabled={form.formState.isSubmitting||exceptionType!=='none'&&!form.watch('sourceWeeklySessionId')}>Salvar sessão</button></form>}</FormDialog>;
}

function NewSession({org,user,refresh,onCreated}:{org:Organization;user:Identity;refresh:()=>Promise<unknown>;onCreated:(id:string)=>void}){
 const root=`/admin/martial-arts/${org.id}`,[page,setPage]=useState(1),[notice,setNotice]=useState(''),query=useQuery({queryKey:['school',user.id,org.id,'classes',page],queryFn:async({signal})=>classes.parse(await(await adminRequest(`${root}/classes?page=${page}`,{signal})).json())}),form=useForm<{classId:string;date:string;startsAt:string;endsAt:string;status:'scheduled'|'cancelled'|'rescheduled';note:string;exceptionType:'none'|'cancelled'|'rescheduled'|'substitute';sourceWeeklySessionId:string;occurrenceDate:string;substituteInstructorId:string}>({defaultValues:{classId:'',date:today,startsAt:'18:00',endsAt:'19:00',status:'scheduled',note:'',exceptionType:'none',sourceWeeklySessionId:'',occurrenceDate:today,substituteInstructorId:''}}),classId=form.watch('classId'),exceptionType=form.watch('exceptionType'),sourceId=form.watch('sourceWeeklySessionId'),options=useQuery({queryKey:['school',user.id,org.id,'schedule-options',classId],enabled:!!classId,queryFn:async({signal})=>scheduleOptions.parse(await(await adminRequest(`${root}/classes/${classId}/schedule-options`,{signal})).json())}),source=options.data?.sessions.find(item=>item.id===sourceId);
 if(query.isPending)return <Loading>Carregando turmas…</Loading>;if(query.isError)return <Feedback title="Turmas indisponíveis" error/>;
 return <><Holiday root={root} groups={query.data.items} user={user} refresh={refresh}/><FormDialog title="Registrar sessão ou exceção de horário"><p>Presenças são registradas por sessão. Exceções ficam vinculadas ao horário semanal e aparecem no site público.</p><form className="stock-form" onSubmit={form.handleSubmit(async value=>{try{const exception=value.exceptionType!=='none',cancelled=value.exceptionType==='cancelled',status=cancelled?'cancelled':value.exceptionType==='rescheduled'?'rescheduled':'scheduled';const response=await adminRequest(root+'/sessions',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({classId:value.classId,date:cancelled?value.occurrenceDate:value.date,startsAt:cancelled?(source?.startsAt??value.startsAt):value.startsAt,endsAt:cancelled?(source?.endsAt??value.endsAt):value.endsAt,status,substituteInstructorId:value.exceptionType==='substitute'?value.substituteInstructorId||null:null,note:value.note||null,sourceWeeklySessionId:exception?value.sourceWeeklySessionId:null,occurrenceDate:exception?value.occurrenceDate:null,revision:0})});const result=z.object({id:z.string()}).parse(await response.json());setNotice('Sessão registrada.');await refresh();onCreated(result.id);}catch(error){setNotice(error instanceof Error?error.message:'Não foi possível registrar a sessão.');}})}><label>Turma<select required {...form.register('classId')}><option value="">Selecione</option>{query.data.items.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><div className="stock-actions"><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Turmas anteriores</button><span>Página {page}</span><button type="button" disabled={!query.data.hasNext} onClick={()=>setPage(p=>p+1)}>Mais turmas</button></div><label>Tipo de registro<select {...form.register('exceptionType')}><option value="none">Sessão avulsa</option><option value="cancelled">Cancelar horário semanal</option><option value="rescheduled">Remarcar horário semanal</option><option value="substitute">Registrar professor substituto</option></select></label>{exceptionType!=='none'&&<>{options.isPending?<Loading>Carregando horários da turma…</Loading>:options.isError?<Feedback title="Horários da turma indisponíveis" error/>:<><label>Horário semanal<select required {...form.register('sourceWeeklySessionId')}><option value="">Selecione</option>{options.data.sessions.map(item=><option key={item.id} value={item.id}>{['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][item.weekday]} · {item.startsAt}–{item.endsAt}</option>)}</select></label><label>Data da ocorrência original<input type="date" required {...form.register('occurrenceDate')}/></label></>}{exceptionType==='substitute'&&<label>Professor substituto<select required {...form.register('substituteInstructorId')}><option value="">Selecione</option>{options.data?.instructors.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}</>}{exceptionType!=='cancelled'&&<><label>{exceptionType==='rescheduled'?'Nova data':'Data da sessão'}<input type="date" required {...form.register('date')}/></label><label>Início<input type="time" required {...form.register('startsAt')}/></label><label>Fim<input type="time" required {...form.register('endsAt')}/></label></>}{exceptionType==='cancelled'&&<p>A ocorrência será cancelada no horário original ({source?.startsAt??'selecione um horário'}–{source?.endsAt??'—'}).</p>}<label>Observação interna<textarea maxLength={1000} {...form.register('note')}/></label><p role="status">{notice}</p><button className="button" disabled={form.formState.isSubmitting|| (exceptionType!=='none'&&(!sourceId||options.isError))}>Registrar sessão</button></form></FormDialog></>;
}

function Holiday({root,groups,user,refresh}:{root:string;groups:z.infer<typeof classes>["items"];user:Identity;refresh:()=>Promise<unknown>}){
 const [group,select]=useState(""),[start,from]=useState(today),[end,to]=useState(today),[kind,choose]=useState("Feriado");
 const [busy,wait]=useState(false),[message,say]=useState("");
 const query=useQuery({queryKey:["closure",user.id,root,group],enabled:!!group,queryFn:async({signal})=>
   scheduleOptions.parse(await(await adminRequest(root+"/classes/"+group+"/schedule-options",{signal})).json())});
 const days=1+(Date.parse(end)-Date.parse(start))/86400000;
 const occurrences=days>0&&days<=366?Array.from({length:days},(_,i)=>{
   const date=new Date(Date.parse(start)+i*86400000);
   return (query.data?.sessions??[]).filter(s=>s.weekday===date.getUTCDay()).map(s=>({date:date.toISOString().slice(0,10),source:s.id,startsAt:s.startsAt,endsAt:s.endsAt}));
 }).flat():[];
 async function apply(){
   wait(true);
   try{
     const response=await adminRequest(root+"/sessions/closure",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},
       body:JSON.stringify({classId:group,kind,confirmed:true,occurrences})});
     if(!response.ok)throw Error();
     say(occurrences.length+" cancelamentos registrados.");select("");await refresh();
   }catch{say("Confira se as aulas são futuras, sem chamada ou exceção já registrada. Atualize a agenda antes de tentar novamente.")}
   finally{wait(false)}
 }
 return <FormDialog title="Feriado ou recesso">
  <fieldset className="school-form-grid" disabled={busy}>
   <label>Turma<select value={group} onChange={e=>{select(e.target.value);say("")}}><option value="">Selecione</option>{groups.filter(g=>g.active).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
   <label>Motivo<select value={kind} onChange={e=>choose(e.target.value)}><option>Feriado</option><option>Recesso</option></select></label>
   <label>De<input type="date" min={today} value={start} onChange={e=>{from(e.target.value);if(e.target.value>end)to(e.target.value)}}/></label>
   <label>Até<input type="date" min={start} value={end} onChange={e=>to(e.target.value)}/></label>
  </fieldset>
  {group&&(query.isPending?<Loading>Consultando horários…</Loading>:query.isError?<Feedback title="Horários indisponíveis" error/>:
  occurrences.length>0&&occurrences.length<=100?<><p>Aulas que serão canceladas na agenda da turma</p>
  <ol>{occurrences.map(o=><li key={o.date+o.source}>{o.date.split("-").reverse().join("/")} · {o.startsAt}–{o.endsAt}</li>)}</ol>
  <button className="button" disabled={busy} onClick={()=>void apply()}>Confirmar {occurrences.length} cancelamento(s)</button></>:<p>Escolha um período de até um ano com 1 a 100 aulas.</p>)}
  <p role="status">{message}</p>
 </FormDialog>;
}
