import { useStudentSearch } from "./student-search";
import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Feedback, Loading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { FormDialog, formatBrl } from './school-ui';
import { parseStoreMoney, StoreMoneyInput } from './store-money';

const students = z.object({ items: z.array(z.object({ id:z.string(),fullName:z.string(),preferredName:z.string().nullable(),status:z.string(),revision:z.number() })),hasNext:z.boolean(),page:z.number() });
export const agreementOptionsSchema = z.object({
 plans:z.array(z.object({ id:z.string(),name:z.string(),revision:z.number(),priceCents:z.union([z.string(),z.number()]),intervalMonths:z.number(),audience:z.enum(['adult','children','both']),modalities:z.array(z.object({disciplineId:z.string(),name:z.string(),weeklyLessons:z.number()})) })),
 slots:z.array(z.object({classId:z.string(),className:z.string(),disciplineId:z.string(),discipline:z.string(),minAge:z.number().nullable(),maxAge:z.number().nullable(),classRevision:z.number(),weeklySessionId:z.string(),weekday:z.number(),startsAt:z.string(),endsAt:z.string()})),
 enrollments:z.array(z.object({id:z.string(),disciplineId:z.string(),status:z.string(),revision:z.number(),startDate:z.string(),endDate:z.string().nullable()})),
 agreements:z.array(z.object({id:z.string(),planName:z.string(),startsOn:z.string(),endsOn:z.string().nullable(),revision:z.number()})),
});
type Options=z.infer<typeof agreementOptionsSchema>;
const weekday=['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];

export function AgreementCreator({org,user,onCreated}:{org:Organization;user:Identity;onCreated:()=>Promise<unknown>}){
 const root=`/admin/martial-arts/${org.id}`,cache=useQueryClient();
 const [cycle,setCycle]=useState("");
 const [open,setOpen]=useState(false),studentSearch=useStudentSearch(),[studentPage,setStudentPage]=useState(1),[studentId,setStudentId]=useState(''),[planId,setPlanId]=useState(''),[startsOn,setStartsOn]=useState(new Date().toISOString().slice(0,10)),[message,setMessage]=useState(''),[slotsByModality,setSlotsByModality]=useState<Record<string,string[]>>({}),[enrollmentByModality,setEnrollmentByModality]=useState<Record<string,string>>({}),[replaceId,setReplaceId]=useState('');
 const studentsQuery=useQuery<z.infer<typeof students>>({queryKey:['school',user.id,org.id,'students',studentPage,studentSearch.text],placeholderData:(data,previous)=>previous?.queryKey[1]===user.id && previous.queryKey[2]===org.id ? data : undefined,queryFn:async({signal})=>students.parse(await(await adminRequest(`${root}/students?page=${studentPage}&search=${encodeURIComponent(studentSearch.text)}`,{signal})).json()),enabled:open});
 const optionsQuery=useQuery({queryKey:['school',user.id,org.id,'agreement-options',studentId],queryFn:async({signal})=>agreementOptionsSchema.parse(await(await adminRequest(`${root}/enrollments/agreements/options?studentId=${encodeURIComponent(studentId)}`,{signal})).json()),enabled:open&&!!studentId});
 const data=optionsQuery.data,plan=data?.plans.find(item=>item.id===planId);
 const choices=useMemo(()=>data?.agreements.filter(item=>item.endsOn===null||item.endsOn>=startsOn)??[],[data,startsOn]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setMessage('');const form=new FormData(event.currentTarget);
  try{
   if(!data||!plan||!studentId)throw new Error('Selecione aluno e plano.');
   const startsOn=String(form.get('startsOn')??''),dueDay=Number(form.get('dueDay')),agreedCents=parseStoreMoney(String(form.get('agreed')??'')),reason=String(form.get('reason')??'').trim()||null;
   if(!startsOn)throw new Error('Informe a data de início.');
   if(BigInt(agreedCents)!==BigInt(String(plan.priceCents))&&!reason)throw new Error('Explique o motivo do valor diferente do plano.');
   const modalities=plan.modalities.map(modality=>{
    const selected=slotsByModality[modality.disciplineId]??[];
    if(selected.length!==modality.weeklyLessons)throw new Error(`${modality.name}: selecione exatamente ${modality.weeklyLessons} horário(s) por semana.`);
    const enrollmentValue=enrollmentByModality[modality.disciplineId]??'new';
    const enrollment=enrollmentValue==='new'?null:data.enrollments.find(item=>item.id===enrollmentValue);
    if(enrollmentValue!=='new'&&!enrollment)throw new Error(`Escolha a matrícula de ${modality.name} ou selecione criar uma nova.`);
    return {disciplineId:modality.disciplineId,enrollmentId:enrollment?.id??null,enrollmentRevision:enrollment?.revision??null,
      slots:selected.map(weeklySessionId=>{const slot=data.slots.find(item=>item.weeklySessionId===weeklySessionId);if(!slot)throw new Error('Um horário selecionado não está mais disponível. Atualize a página.');return {weeklySessionId,classRevision:slot.classRevision};})};
   });
   const replaces=choices.find(item=>item.id===replaceId);
   const cycleChange=replaces?{decision:cycle,reason:String(form.get("cycleReason")??"").trim()}:undefined;
   if(replaces&&(!cycle||!cycleChange||cycleChange.reason.length<3))throw new Error("Escolha o tratamento do ciclo e justifique a mudança.");
   const response=await adminRequest(`${root}/enrollments/agreements`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({studentId,planId,planRevision:plan.revision,agreedCents,priceOverrideReason:reason,startsOn,dueDay,cycleChange,replacesStudentPlan:replaces?{id:replaces.id,revision:replaces.revision}:null,modalities})});
   const result=await response.json().catch(()=>null) as {message?:string|string[]}|null;
   if(!response.ok)throw new Error(Array.isArray(result?.message)?result.message.join(' '):result?.message??'Não foi possível salvar o contrato.');
   setMessage('Contrato salvo. Uma única atribuição financeira foi criada para o plano.');setOpen(false);setPlanId('');setStudentId('');setSlotsByModality({});setEnrollmentByModality({});setReplaceId('');
   await cache.invalidateQueries({queryKey:['school',user.id,org.id,'enrollments']});await onCreated();
  }catch(error){setMessage(error instanceof Error?error.message:'Não foi possível salvar o contrato.');}
 }
 return <FormDialog title="Novo contrato" control={{open,onChange:setOpen}}>
  {studentsQuery.isPending?<Loading>Carregando alunos…</Loading>:studentsQuery.isError?<Feedback title="Alunos indisponíveis" error/>:<form className="stock-form" onSubmit={submit}>
   {studentSearch.field(() => { setStudentPage(1); setStudentId(""); setPlanId(""); setSlotsByModality({}); setEnrollmentByModality({}); setReplaceId("") })}<label>Aluno<select disabled={studentsQuery.isPlaceholderData} required value={studentId} onChange={event=>{setStudentId(event.target.value);setPlanId('');setSlotsByModality({});setEnrollmentByModality({});setReplaceId('');}}><option value="">Selecione</option>{studentsQuery.data.items.filter(item=>item.status==='active').map(item=><option key={item.id} value={item.id}>{item.preferredName||item.fullName}</option>)}</select></label>
   <div className="stock-actions"><button type="button" disabled={studentPage===1} onClick={()=>setStudentPage(page=>page-1)}>Alunos anteriores</button><span>Página {studentPage}</span><button type="button" disabled={!studentsQuery.data.hasNext} onClick={()=>setStudentPage(page=>page+1)}>Mais alunos</button></div>
   {studentId&&(optionsQuery.isPending?<Loading>Carregando planos, matrículas e horários…</Loading>:optionsQuery.isError?<Feedback title="Opções de contrato indisponíveis" error/>:data&&<>
    <label>Plano comercial<select required value={planId} onChange={event=>{setPlanId(event.target.value);setSlotsByModality({});setEnrollmentByModality({});}}><option value="">Selecione um plano disponível</option>{data.plans.map(item=><option key={item.id} value={item.id}>{item.name} · {item.modalities.map(modality=>`${modality.name}: ${modality.weeklyLessons}/semana`).join(' + ')} · {formatBrl(item.priceCents)}/mês</option>)}</select></label>
    {plan&&<>
     <p>O preço configurado é {formatBrl(plan.priceCents)}. As modalidades e quantidades semanais serão salvas como parte deste contrato.</p>
     {data.agreements.length>0&&<label>Contrato a substituir (opcional)<select value={replaceId} onChange={event=>{setReplaceId(event.target.value);setCycle("")}}><option value="">Nenhum contrato vigente</option>{choices.map(item=><option key={item.id} value={item.id}>{item.planName} · início {item.startsOn}{item.endsOn?` · fim ${item.endsOn}`:''}</option>)}</select></label>}
     {replaceId&&<fieldset className="school-form-wide"><legend>Mudança contratual</legend>
      <label>Tratamento do ciclo<select required value={cycle} onChange={e=>{
       const choice=e.target.value;setCycle(choice);
       const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date());
       const first=new Date(day.slice(0,7)+"-01T00:00:00Z");first.setUTCMonth(first.getUTCMonth()+1);
       if(choice!=="scheduled")setStartsOn(choice==="next"?first.toISOString().slice(0,10):day);
      }}><option value="">Selecione</option><option value="scheduled">Outra vigência futura</option><option value="next">Próximo vencimento mensal</option>
       <option value="manual">Imediata com ajuste manual</option><option value="no_extra">Imediata sem cobrança adicional neste ciclo</option></select></label>
      <label>Justificativa<input name="cycleReason" minLength={3} maxLength={500} required/></label>
      {cycle&&<p>Vigência a partir de {startsOn.split("-").reverse().join("/")}. Cobranças emitidas e pagamentos serão preservados. {cycle==="manual"?"Registre o ajuste autorizado separadamente em Financeiro.":cycle==="scheduled"?"O novo valor segue a vigência selecionada.":cycle==="next"?"O novo valor vale a partir da próxima competência mensal.":"O novo acordo não emitirá mensalidade nesta competência."}</p>}
     </fieldset>}
     <label>Data de início<input name="startsOn" type="date" required value={startsOn} onChange={event=>{setStartsOn(event.target.value);setReplaceId(value=>choices.some(item=>item.id===value)?value:'');}}/></label>
     <label>Dia de vencimento<input name="dueDay" type="number" min={1} max={28} defaultValue={10} required/></label>
     <label>Valor mensal acordado (R$)<StoreMoneyInput name="agreed" cents={plan.priceCents} required/></label>
     <label>Motivo do valor diferente<input name="reason" maxLength={500} placeholder="Preencha somente se o valor acordado diferir do plano"/></label>
     <fieldset><legend>Modalidades, matrículas e horários</legend>{plan.modalities.map(modality=>{
      const availableSlots=data.slots.filter(slot=>slot.disciplineId===modality.disciplineId),selected=slotsByModality[modality.disciplineId]??[];
      const enrollments=data.enrollments.filter(item=>item.disciplineId===modality.disciplineId&&['active','suspended'].includes(item.status));
      return <fieldset key={modality.disciplineId}><legend>{modality.name} · {modality.weeklyLessons} aula(s) por semana</legend>
       <label>Matrícula para esta modalidade<select required value={enrollmentByModality[modality.disciplineId]??(enrollments.length?'':'new')} onChange={event=>setEnrollmentByModality(current=>({...current,[modality.disciplineId]:event.target.value}))}><option value="">Escolha uma opção</option><option value="new">Criar nova matrícula</option>{enrollments.map(item=><option key={item.id} value={item.id}>Matrícula {item.status==='active'?'ativa':'suspensa'} · desde {item.startDate}</option>)}</select></label>
       {availableSlots.map(slot=><label key={slot.weeklySessionId}><input type="checkbox" checked={selected.includes(slot.weeklySessionId)} onChange={event=>setSlotsByModality(current=>({...current,[modality.disciplineId]:event.target.checked?[...selected,slot.weeklySessionId]:selected.filter(id=>id!==slot.weeklySessionId)}))}/>{slot.className} · {weekday[slot.weekday]} · {slot.startsAt}–{slot.endsAt}</label>)}
       {!availableSlots.length&&<p>Nenhum horário configurado para esta modalidade. Configure as turmas antes de criar o contrato.</p>}
       <p>{selected.length} de {modality.weeklyLessons} horários selecionados.</p>
      </fieldset>;
     })}</fieldset>
    </>}
    {!data.plans.length&&<p>Nenhum plano disponível com limite semanal configurado.</p>}
   </>)}
   <button className="button" disabled={!plan||optionsQuery.isPending}>Salvar contrato e matrículas</button><p role="status">{message}</p>
  </form>}
 </FormDialog>;
}
