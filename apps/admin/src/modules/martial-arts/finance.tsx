import { CalendarRange, ChevronDown } from "lucide-react";
import { DashboardCharts, TrendCard } from "../../components/dashboard-charts";
import { ChartFilter, dayTick, monthTick, periodLabel, range } from "../../components/chart-period";
import { useStudentSearch } from "./student-search";
import { StoreMoneyInput, parseStoreMoney } from "./store-money";
import { StudentCombobox } from "./student-combobox";
import { FormDialog, SchoolTable, SchoolBack } from "./school-ui";
import { Modal } from "../../components/modal";
import {useState} from 'react';import {useForm} from 'react-hook-form';import {useQuery,useQueryClient} from '@tanstack/react-query';import {Link,useParams,useSearchParams} from 'react-router-dom';import {z} from 'zod';import {Feedback,Loading,PageHeading} from '../../components/ui';import {adminRequest,type Identity,type Organization} from '../../lib/auth-api';
const amount=z.union([z.string(),z.number()]);const charge=z.object({id:z.uuid(),studentId:z.uuid(),kind:z.string(),description:z.string(),originalCents:amount,discountCents:amount,dueDate:z.string(),cancelledAt:z.string().nullable(),revision:z.number()});const page=z.object({items:z.array(charge.extend({studentName:z.string(),payers:z.array(z.object({id:z.string(),name:z.string()})).default([]),payerName:z.string().nullable(),periodStart:z.string().nullable(),createdAt:z.string(),finalCents:z.string(),paidCents:z.string(),balanceCents:z.string(),overdue:z.boolean()})),page:z.number(),hasNext:z.boolean()});const payment=z.object({id:z.uuid(),amountCents:amount,date:z.string(),method:z.string(),reference:z.string().nullable(),notes:z.string().nullable(),reversedAt:z.string().nullable(),reversalReason:z.string().nullable()});const detail=z.object({charge:charge.extend({cancellationReason:z.string().nullable(),periodStart:z.string().nullable(),discountSource:z.enum(['none','manual','family']),discountSnapshot:z.record(z.string(),z.unknown()).nullable(),discountReason:z.string().nullable()}),payments:z.array(payment)});const money=(v:string|number):string=>{const n=BigInt(v);if(n<0n)return "-"+money(String(-n));return `R$ ${(n/100n).toLocaleString('pt-BR')},${(n%100n).toString().padStart(2,'0')}`;};
const studentStatusLabels: Record<string, string> = { active: "Ativo", suspended: "Suspenso", inactive: "Inativo", former: "Ex-aluno" };
function service(org:string,csrf:string){const root=`/admin/martial-arts/${org}`;return {read:async<T,>(path:string,schema:z.ZodType<T>,signal:AbortSignal)=>schema.parse(await(await adminRequest(root+path,{signal})).json()),write:async(path:string,method:string,body:unknown)=>{await adminRequest(root+path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)});}};}
const chargeKinds = {
  recurring: 'Mensalidade', enrollment: 'Matrícula', exam: 'Exame', store: 'Compra na loja', other: 'Outra',
};
const paymentMethods: Record<string, string> = { pix: 'Pix', cash: 'Dinheiro', debit_card: 'Cartão de débito', credit_card: 'Cartão de crédito', bank_transfer: 'Transferência', other: 'Outro' };
const dateLabel = (value: string) => value.slice(0, 10).split('-').reverse().join('/');
const localDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

export function FinanceList({ org, user }: { org: Organization; user: Identity }) {
  const pref="school.charges."+user.id+"."+org.id;
  const [short,condense]=useState(()=>localStorage.getItem(pref+".short")==="1");
  const [message,notify]=useState("");
  const [selected,select]=useState<Bill[]>([]);
  const canBatch=org.permissions.includes("martial_arts.payments.manage");
  const [showCharts,setShowCharts] = useState(false);
  const [index, setIndex] = useState(1);
  const [searchParams] = useSearchParams();
  const student = z.uuid().safeParse(searchParams.get('aluno'));
  const [filters, setFilters] = useState({ plan:'',modality:'',search: '', status: 'all', kind: '', period: '', dueDate: '', overdue: '', studentId: student.success ? student.data : '' });
  const changeFilter = (field: keyof typeof filters, value: string) => {
    setFilters(current => ({ ...current, [field]: value }));
    setIndex(1);
  };
  const api = service(org.id, user.csrf);
  const client = useQueryClient();
  const key = ['school', user.id, org.id, 'charges'];
  const params = new URLSearchParams({ page: String(index) });
  if(org.permissions.includes("martial_arts.guardians.read"))params.set("payers","yes");
  for (const [field, value] of Object.entries(filters)) {
    if (value) params.set(field, field === 'period' ? value + '-01' : value);
  }
  const charges = useQuery({
    queryKey: [...key, index, filters],
    queryFn: ({ signal }) => api.read('/charges?' + params, page, signal),
  });
  const canReadStudents = org.permissions.includes('martial_arts.students.read');

  return <div className="school-page stock-page">
    <PageHeading title="Financeiro" description="Cobranças, pagamentos e descontos da escola." />
    {canBatch&&selected.length>0&&<Batch key={selected.map(i=>i.id).join()} bills={selected} clear={()=>select([])} org={org} user={user}/>}
    {org.permissions.includes("martial_arts.reports.read") &&
      <details className="school-panel finance-insights" onToggle={event=>setShowCharts(event.currentTarget.open)}>
        <summary>Gráficos financeiros</summary>
        {showCharts && <FinancialInsights org={org} user={user} compact/>}
      </details>}
    {canReadStudents && <details className="school-panel"><summary>Grupos familiares e descontos</summary><FamilyGroups org={org} user={user}/></details>}
    {org.permissions.includes('martial_arts.charges.manage') && canReadStudents &&
      <ManualCharge org={org} user={user} saved={() => client.invalidateQueries({ queryKey: key })}/>}
    <h2>Cobranças</h2>
    {org.permissions.includes('martial_arts.plans.read') && org.permissions.includes('martial_arts.charges.manage') &&
      <Link to="/martial-arts/plans">Gerar mensalidade pelo plano atribuído</Link>}
    <div className="stock-section stock-form school-management-filters">
      <label>Buscar aluno ou cobrança<input type="search" maxLength={100} value={filters.search}
        placeholder="Nome do aluno ou descrição" onChange={event => changeFilter('search', event.target.value)}/></label>
      {canReadStudents && <StudentCombobox organizationId={org.id} userId={user.id} value={filters.studentId}
        onChange={value => changeFilter('studentId', value)}/>}
      <label>Tipo<select value={filters.kind} onChange={event => changeFilter('kind', event.target.value)}>
        <option value="">Todos</option>
        {Object.entries(chargeKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {org.permissions.includes("martial_arts.plans.read") && <>
        <label>Plano<input type="search" value={filters.plan} maxLength={120} onChange={e=>changeFilter("plan",e.target.value)}/></label>
        <label>Modalidade do acordo<input type="search" value={filters.modality} maxLength={150} onChange={e=>changeFilter("modality",e.target.value)}/></label>
      </>}
      <label>Período de cobrança<input type="month" value={filters.period} onChange={event => changeFilter('period', event.target.value)}/></label>
      <label>Vencimento<input type="date" value={filters.dueDate} onChange={event => changeFilter('dueDate', event.target.value)}/></label>
      <label>Situação<select value={filters.status} onChange={event => changeFilter('status', event.target.value)}>
        <option value="all">Todas</option><option value="open">Em aberto</option>
        <option value="partial">Parcialmente pagas</option><option value="paid">Quitadas</option><option value="cancelled">Canceladas</option>
      </select></label>
      <label>Atraso<select value={filters.overdue} onChange={event => changeFilter('overdue', event.target.value)}>
        <option value="">Todas</option><option value="yes">Vencidas</option><option value="no">Sem atraso</option>
      </select></label>
    </div>
    <details className="school-panel"><summary>Preferências da listagem</summary>
      <div className="stock-actions">
       <button role="switch" aria-checked={short} onClick={()=>{localStorage.setItem(pref+".short",short?"0":"1");condense(!short)}}>Ocultar valores originais e descontos</button>
       <button onClick={()=>{
         const {period,dueDate,kind,status,overdue}=filters;
         localStorage.setItem(pref,JSON.stringify({period,dueDate,kind,status,overdue}));
         notify("Datas, tipo, situação e atraso salvos neste navegador.");
       }}>Salvar filtros</button>
       <button onClick={()=>{
          try{
           const preset=z.object({period:z.string(),dueDate:z.string(),kind:z.string(),status:z.string(),overdue:z.string()}).parse(JSON.parse(localStorage.getItem(pref)??"null"));
           setFilters(old=>({...old,...preset}));setIndex(1);notify("Filtros aplicados.");
          }catch{notify("Nenhum filtro válido salvo.")}
       }}>Aplicar filtros salvos</button>
       <span role="status">{message}</span>
      </div>
    </details>
    {charges.isPending ? <Loading>Carregando cobranças…</Loading> : charges.isError
      ? <Feedback title="Cobranças indisponíveis" error/>
      : <>
        {charges.data.items.length ? <SchoolTable label="Cobranças" columns={[
          'Aluno', 'Responsável pagador', 'Descrição', 'Tipo', 'Período', ...(short?[]:['Original','Desconto']), 'Total',
          'Pago', 'Saldo', 'Vencimento', 'Situação', 'Criação',
        ]}>
          {charges.data.items.map(item => <tr key={item.id}>
            <td><div className="school-charge-student">
              <span>{item.studentName}</span>
              {canBatch&&BigInt(item.balanceCents)>0&&<button type="button" aria-pressed={selected.some(s=>s.id===item.id)} onClick={()=>select(old=>old.some(i=>i.id===item.id)?old.filter(i=>i.id!==item.id):[...old,item])}>{selected.some(i=>i.id===item.id)?"Remover do lote":"Selecionar"}</button>}
              <Link to={`/martial-arts/finance/${item.id}`}>Abrir cobrança</Link>
            </div></td><td>{item.payerName ?? (item.payers.map(p=>p.name).join(', ')||'—')}</td><td>{item.description}</td>
            <td>{chargeKinds[item.kind as keyof typeof chargeKinds] ?? item.kind}</td>
            <td>{item.periodStart ? item.periodStart.slice(0, 7).split('-').reverse().join('/') : '—'}</td>
            {!short&&<><td>{money(item.originalCents)}</td><td>{money(item.discountCents)}</td></>}<td>{money(item.finalCents)}</td>
            <td>{money(item.paidCents)}</td><td>{money(item.balanceCents)}</td><td>{dateLabel(item.dueDate)}</td>
            <td><span className="stock-badge">{item.cancelledAt ? 'Cancelada' : item.balanceCents === '0' ? 'Quitada' : item.overdue ? 'Vencida' : 'Em aberto'}</span></td>
            <td>{localDate.format(new Date(item.createdAt))}</td>
          </tr>)}
        </SchoolTable> : <p>Nenhuma cobrança corresponde aos filtros.</p>}
        <div className="stock-actions">
          <button disabled={index === 1} onClick={() => setIndex(index - 1)}>Anterior</button>
          <span>Página {index}</span>
          <button disabled={!charges.data.hasNext} onClick={() => setIndex(index + 1)}>Próxima</button>
        </div>
      </>}
  </div>;
}
const familyMember=z.object({id:z.uuid(),fullName:z.string(),status:z.string(),primary:z.boolean()}),family=z.object({id:z.uuid(),name:z.string(),discountEnabled:z.boolean(),discountPercent:z.number(),discountScope:z.enum(['all_members','additional_members']),primaryStudentId:z.uuid().nullable(),minimumEligibleStudents:z.number(),revision:z.number(),members:z.array(familyMember)}),families=z.object({items:z.array(family),hasNext:z.boolean(),page:z.number()}),studentPage=z.object({items:z.array(z.object({id:z.uuid(),fullName:z.string(),status:z.string()})),hasNext:z.boolean()}),familyPreview=z.object({group:z.object({discountEnabled:z.boolean(),discountPercent:z.number(),discountScope:z.string(),minimumEligibleStudents:z.number()}),eligibleStudents:z.number(),minimumMet:z.boolean(),primaryEligible:z.boolean(),discountActive:z.boolean(),plans:z.array(z.object({studentName:z.string(),priceCents:z.string(),discountCents:z.string(),payableCents:z.string(),discountApplies:z.boolean(),isPrimary:z.boolean()}))});
type FamilyForm={revision:number;name:string;discountEnabled:boolean;discountPercent:number;discountScope:'all_members'|'additional_members';primaryStudentId:string;minimumEligibleStudents:number;members:string[]};
function FamilyGroups({org,user}:{org:Organization;user:Identity}){const api=service(org.id,user.csrf),cache=useQueryClient(),key=['school',user.id,org.id,'family-groups'],canManage=org.permissions.includes('martial_arts.charges.manage')&&org.permissions.includes('martial_arts.students.manage'),[groupPage,setGroupPage]=useState(1),studentSearch=useStudentSearch(),[studentPageNo,setStudentPageNo]=useState(1),[selected,setSelected]=useState<string[]>([]),[editing,setEditing]=useState<z.infer<typeof family>|null>(null),[formOpen,setFormOpen]=useState(false),[previewId,setPreviewId]=useState(''),[period,setPeriod]=useState(new Date().toISOString().slice(0,7)+'-01'),[message,setMessage]=useState('');const groups=useQuery({queryKey:[...key,groupPage],queryFn:({signal})=>api.read(`/family-groups?page=${groupPage}`,families,signal)}),students=useQuery<z.infer<typeof studentPage>>({queryKey:['school',user.id,org.id,'family-students',studentPageNo,studentSearch.text],placeholderData:(data,previous)=>previous?.queryKey[1]===user.id && previous.queryKey[2]===org.id ? data : undefined,queryFn:({signal})=>api.read(`/students?page=${studentPageNo}&search=${encodeURIComponent(studentSearch.text)}`,studentPage,signal),enabled:canManage}),preview=useQuery({queryKey:[...key,'preview',previewId,period],queryFn:({signal})=>api.read(`/family-groups/${previewId}/preview?${new URLSearchParams({periodStart:period})}`,familyPreview,signal),enabled:!!previewId});const form=useForm<FamilyForm>({defaultValues:{revision:0,name:'',discountEnabled:false,discountPercent:0,discountScope:'all_members',primaryStudentId:'',minimumEligibleStudents:2,members:[]}});if(groups.isPending)return <Loading>Carregando grupos familiares…</Loading>;if(groups.isError)return <Feedback title="Grupos familiares indisponíveis" error/>;async function save(v:FamilyForm){try{const body={...v,members:selected,primaryStudentId:v.primaryStudentId||null};await api.write(editing?`/family-groups/${editing.id}`:'/family-groups',editing?'PUT':'POST',body);setMessage('Grupo familiar salvo. Regras valem para cobranças futuras.');setFormOpen(false);setEditing(null);setSelected([]);form.reset();await cache.invalidateQueries({queryKey:key});}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível salvar o grupo.');}}function edit(g:z.infer<typeof family>){setFormOpen(true);setEditing(g);setSelected(g.members.map(m=>m.id));form.reset({...g,primaryStudentId:g.primaryStudentId??'',members:g.members.map(m=>m.id)});setMessage('');}return <section className="stock-page" aria-labelledby="family-title"><h2 id="family-title">Grupos familiares</h2><p>Descontos familiares são opcionais e afetam somente novas cobranças recorrentes. A associação financeira não define parentesco nem guarda legal.</p>{groups.data.items.length?<SchoolTable label="Grupos familiares" columns={["Grupo","Integrantes","Desconto","Mínimo de alunos ativos","Ações"]}>{groups.data.items.map(g=><tr key={g.id}><td>{g.name}</td><td>{g.members.length}</td><td>{g.discountEnabled?`${g.discountPercent}% (${g.discountScope==='all_members'?'todos os elegíveis':'integrantes adicionais'})`:'Desativado'}</td><td>{g.minimumEligibleStudents}</td><td><div className="stock-actions">{canManage&&<button className="button" type="button" onClick={()=>edit(g)}>Editar</button>}<button className="button" type="button" onClick={()=>setPreviewId(g.id)}>Prévia</button></div></td></tr>)}</SchoolTable>:<p>Nenhum grupo familiar cadastrado.</p>}<div className="stock-actions"><button type="button" disabled={groupPage===1} onClick={()=>setGroupPage(n=>n-1)}>Grupos anteriores</button><span>Página {groupPage}</span><button type="button" disabled={!groups.data.hasNext} onClick={()=>setGroupPage(n=>n+1)}>Mais grupos</button></div>{canManage&&<FormDialog title={editing?'Editar grupo familiar':'Criar grupo familiar'} control={{open:formOpen,onChange:next=>{setFormOpen(next);setMessage('');if(!next){setEditing(null);setSelected([]);form.reset();}}}}><form className="stock-form" onSubmit={form.handleSubmit(v=>save({...v,members:selected}))}><label>Nome<input required maxLength={120} {...form.register('name')}/></label><label><input type="checkbox" {...form.register('discountEnabled')}/> Ativar desconto familiar</label><label>Percentual (0–100)<input type="number" min="0" max="100" {...form.register('discountPercent',{valueAsNumber:true})}/></label><label>Aplicação<select {...form.register('discountScope')}><option value="all_members">Todos os integrantes elegíveis</option><option value="additional_members">Somente integrantes adicionais</option></select></label><label>Mínimo de alunos ativos elegíveis<input type="number" min="1" max="20" {...form.register('minimumEligibleStudents',{valueAsNumber:true})}/></label><fieldset><legend>Integrantes financeiros</legend>{studentSearch.field(() => { setStudentPageNo(1);  })}{students.isPending?<p>Carregando alunos…</p>:students.isError?<p role="alert">Alunos indisponíveis.</p>:students.data.items.map(s=><label key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>{const next=e.target.checked?[...selected,s.id]:selected.filter(x=>x!==s.id);setSelected(next);if(!next.includes(form.getValues('primaryStudentId')))form.setValue('primaryStudentId','');}}/> {s.fullName} · {studentStatusLabels[s.status] ?? s.status}</label>)}<div className="stock-actions"><button type="button" disabled={studentPageNo===1} onClick={()=>setStudentPageNo(n=>n-1)}>Alunos anteriores</button><span>Página {studentPageNo}</span><button type="button" disabled={!students.data?.hasNext} onClick={()=>setStudentPageNo(n=>n+1)}>Mais alunos</button></div></fieldset>{form.watch('discountScope')==='additional_members'&&<label>Aluno que pagará integral<select required {...form.register('primaryStudentId')}><option value="">Selecione integrante</option>{selected.map(id=>{const m=groups.data.items.flatMap(g=>g.members).find(x=>x.id===id),s=students.data?.items.find(x=>x.id===id);return <option key={id} value={id}>{m?.fullName??s?.fullName??'Aluno selecionado'}</option>})}</select></label>}<input type="hidden" {...form.register('revision',{valueAsNumber:true})}/><div className="stock-actions"><button className="button" disabled={form.formState.isSubmitting||selected.length===0}>Salvar grupo</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setSelected([]);form.reset();setFormOpen(false);}}>Cancelar edição</button>}</div><p>Elegibilidade é calculada para o período com alunos ativos e plano recorrente ativo cuja vigência e intervalo incluam o mês escolhido.</p>{formOpen&&message&&<p role="alert">{message}</p>}</form></FormDialog>}{message&&!formOpen&&<p role="status">{message}</p>}{previewId&&<div><h3>Prévia do desconto</h3><label>Período<input type="date" value={period} onChange={e=>setPeriod(e.target.value.slice(0,7)+'-01')}/></label>{preview.isPending?<p>Calculando…</p>:preview.isError?<p role="alert">Prévia indisponível.</p>:<><p>{preview.data.eligibleStudents} aluno(s) elegível(is); mínimo {preview.data.minimumMet?'atingido':'não atingido'}. Regra {preview.data.discountActive?'ativa':'inativa'}.</p><ul>{preview.data.plans.map(p=><li key={p.studentName+p.priceCents}>{p.studentName}: {money(p.priceCents)} − {money(p.discountCents)} = {money(p.payableCents)}{p.isPrimary?' · valor integral':''}</li>)}</ul></>}<button type="button" onClick={()=>setPreviewId('')}>Fechar prévia</button></div>}</section>}
const manualKind = z.enum(['enrollment', 'exam', 'other']);

function ManualCharge({ org, user, saved, template }: {
  org: Organization; user: Identity; saved: () => Promise<unknown>;
  template?: z.infer<typeof detail>['charge'];
}) {
  const [studentId, setStudentId] = useState(template?.studentId ?? '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return <FormDialog title={template ? 'Duplicar cobrança avulsa' : 'Emitir cobrança avulsa'}>
    <form className="stock-form" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const field = (name: string) => String(data.get(name) ?? '').trim();
      setBusy(true);
      setMessage('');
      try {
        if (!studentId) throw new Error('Selecione um aluno nos resultados.');
        const discountCents = parseStoreMoney(field('discount') || '0');
        await service(org.id, user.csrf).write('/charges', 'POST', {
          studentId, kind: manualKind.parse(field('kind')), description: field('description'),
          originalCents: parseStoreMoney(field('original')), discountCents,
          discountReason: discountCents ? field('discountReason') : null, dueDate: field('dueDate'),
        });
        form.reset();
        if (!template) setStudentId('');
        setMessage('Cobrança emitida.');
        await saved();
      } catch (failure) {
        setMessage(failure instanceof Error ? failure.message : 'Não foi possível emitir.');
      } finally { setBusy(false); }
    }}>
      {template ? <p>Revise os dados. A nova cobrança será emitida para o mesmo aluno.</p> :
        <StudentCombobox organizationId={org.id} userId={user.id} value={studentId} onChange={setStudentId}/>}
      <label>Tipo<select name="kind" defaultValue={template?.kind ?? 'other'}>
        <option value="enrollment">Matrícula</option><option value="exam">Exame</option><option value="other">Outra</option>
      </select></label>
      <label>Descrição<input name="description" required maxLength={300} defaultValue={template?.description}/></label>
      <label>Valor original (R$)<StoreMoneyInput name="original" cents={template?.originalCents} required/></label>
      <label>Desconto (R$)<StoreMoneyInput name="discount" cents={template?.discountCents}/></label>
      <label>Motivo do desconto<input name="discountReason" maxLength={500} defaultValue={template?.discountReason ?? ''}/></label>
      <label>Vencimento<input name="dueDate" type="date" required defaultValue={template?.dueDate}/></label>
      {template && <label><input type="checkbox" required/> Confirmo a emissão de uma cobrança adicional.</label>}
      <p role="status">{message}</p>
      <button className="button" disabled={busy}>{template ? 'Confirmar nova cobrança' : 'Emitir cobrança'}</button>
    </form>
  </FormDialog>;
}

function CorrectCharge({ org, user, charge, refresh }: {
  org: Organization; user: Identity; charge: z.infer<typeof detail>['charge']; refresh: () => Promise<unknown>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const family = charge.discountSource === 'family';
  return <FormDialog title="Corrigir cobrança">
    <form className="stock-form" onSubmit={async event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const field = (name: string) => String(fields.get(name) ?? '').trim();
      setBusy(true);
      setError('');
      try {
        await service(org.id, user.csrf).write(`/charges/${charge.id}`, 'PUT', {
          revision: charge.revision, description: field('description'), dueDate: field('dueDate'),
          periodStart: field('period') ? field('period') + '-01' : undefined,
          originalCents: family ? Number(charge.originalCents) : parseStoreMoney(field('original')),
          discountCents: family ? Number(charge.discountCents) : parseStoreMoney(field('discount') || '0'),
          discountReason: field('discountReason') || null, reason: field('reason'),
        });
        await refresh();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Não foi possível corrigir a cobrança.');
      } finally { setBusy(false); }
    }}>
      <label>Descrição<input name="description" defaultValue={charge.description} required maxLength={300}/></label>
      <label>Vencimento<input name="dueDate" type="date" defaultValue={charge.dueDate} required/></label>
      {charge.periodStart && (family
        ? <p>Período de emissão: {charge.periodStart.slice(0, 7).split('-').reverse().join('/')}.</p>
        : <label>Período<input name="period" type="month" defaultValue={charge.periodStart.slice(0, 7)} required/></label>)}
      {family ? <p>Os valores do desconto familiar ficam preservados.</p> : <>
        <label>Valor original (R$)<StoreMoneyInput name="original" cents={charge.originalCents} required/></label>
        <label>Desconto (R$)<StoreMoneyInput name="discount" cents={charge.discountCents}/></label>
        <label>Motivo do desconto<input name="discountReason" defaultValue={charge.discountReason ?? ''} maxLength={500}/></label>
      </>}
      <label>Justificativa da correção<textarea name="reason" required maxLength={500}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="button" disabled={busy}>Confirmar correção</button>
    </form>
  </FormDialog>;
}

function CancelCharge({ org, user, charge, refresh }: {
  org: Organization; user: Identity; charge: z.infer<typeof detail>['charge']; refresh: () => Promise<unknown>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <FormDialog drawer={false} title="Cancelar cobrança">
    <form className="stock-form" onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError('');
      const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
      try {
        await service(org.id, user.csrf).write(`/charges/${charge.id}/cancel`, 'PUT', { revision: charge.revision, reason });
        await refresh();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Não foi possível cancelar a cobrança.');
      } finally { setBusy(false); }
    }}>
      <p>A cobrança cancelada ficará no histórico. Pagamentos ativos precisam ser estornados antes.</p>
      <label>Motivo do cancelamento<textarea name="reason" required maxLength={500}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="button" disabled={busy}>Confirmar cancelamento</button>
    </form>
  </FormDialog>;
}

function ChargeForm({org,user,data,refresh}:{org:Organization;user:Identity;data:z.infer<typeof detail>;refresh:()=>Promise<unknown>}){const api=service(org.id,user.csrf),[message,setMessage]=useState(''),[reverseId,setReverseId]=useState<string|null>(null),[reverseReason,setReverseReason]=useState(''),[reversing,setReversing]=useState(false);const {register,handleSubmit,formState:{isSubmitting},reset}=useForm<{amount:string;date:string;method:string;reference:string;notes:string}>({defaultValues:{amount:'',date:new Date().toISOString().slice(0,10),method:'pix',reference:'',notes:''}});const mayPay=org.permissions.includes('martial_arts.payments.manage');const mayReverse=data.charge.kind==='store'?org.permissions.includes('martial_arts.store.financial.correct'):mayPay;async function reverse(){if(!reverseId||!reverseReason.trim())return;setReversing(true);try{await api.write(`/payments/${reverseId}/reverse`,'PUT',{revision:data.charge.revision,reason:reverseReason.trim()});await refresh();setMessage('Pagamento marcado como estornado no controle interno.');setReverseId(null);setReverseReason('');}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível estornar.');}finally{setReversing(false);}}return <><section className="school-panel"><h2>Resumo da cobrança</h2><dl className="dashboard-metrics"><div className="dashboard-metric"><dt>Valor original</dt><dd>{money(data.charge.originalCents)}</dd></div><div className="dashboard-metric"><dt>Desconto registrado</dt><dd>{money(data.charge.discountCents)}</dd></div><div className="dashboard-metric"><dt>Vencimento</dt><dd>{dateLabel(data.charge.dueDate)}</dd></div></dl></section>{data.charge.discountSource==='family'&&<p>Desconto familiar de {String(data.charge.discountSnapshot?.discountPercent)}% · regra {String(data.charge.discountSnapshot?.familyGroupName)} registrada no momento da emissão.</p>}{data.charge.discountSource==='manual'&&data.charge.discountReason&&<p>Exceção individual: {data.charge.discountReason}</p>}{data.charge.cancelledAt&&<><p>Cobrança cancelada.</p>{data.charge.cancellationReason&&<p>Motivo: {data.charge.cancellationReason}</p>}</>}{org.permissions.includes('martial_arts.charges.manage') && !data.charge.cancelledAt && data.charge.kind !== 'store' &&
  <CancelCharge org={org} user={user} charge={data.charge} refresh={refresh}/>}<h2>Pagamentos</h2>{data.payments.length?<ul>{data.payments.map(p=><li key={p.id}>{dateLabel(p.date)} · {money(p.amountCents)} · {paymentMethods[p.method] ?? p.method}{p.reference&&` · Referência: ${p.reference}`}{p.reversedAt?` · Estornado em ${localDate.format(new Date(p.reversedAt))}${p.reversalReason?' · '+p.reversalReason:''}`:mayReverse&&<button type="button" onClick={()=>{setReverseId(p.id);setReverseReason('');}}>Estornar</button>}</li>)}</ul>:<p>Nenhum pagamento registrado.</p>}{mayPay&&!data.charge.cancelledAt&&<form className="school-panel stock-form" onSubmit={handleSubmit(async ({amount,...v})=>{try{await api.write(`/charges/${data.charge.id}/payments`,'POST',{...v,amountCents:parseStoreMoney(amount),revision:data.charge.revision,reference:v.reference||null,notes:v.notes||null});reset();await refresh();setMessage('Pagamento registrado.');}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível registrar.');}})}><h2>Registrar pagamento</h2><label>Valor recebido (R$)<StoreMoneyInput required {...register('amount')}/></label><label>Data<input required type="date" {...register('date')}/></label><label>Forma<select {...register('method')}><option value="pix">PIX</option><option value="cash">Dinheiro</option><option value="debit_card">Cartão de débito</option><option value="credit_card">Cartão de crédito</option><option value="bank_transfer">Transferência</option><option value="other">Outro</option></select></label><label>Referência<input maxLength={300} {...register('reference')}/></label><label>Observações<textarea maxLength={1000} {...register('notes')}/></label><button className="button" disabled={isSubmitting}>Registrar</button></form>}<p role="status">{message}</p>{reverseId&&<Modal title="Estornar pagamento" close={()=>{if(!reversing)setReverseId(null);}} busy={reversing}><form className="stock-form" onSubmit={event=>{event.preventDefault();void reverse();}}><p>O estorno é apenas um registro interno. Nenhum valor será devolvido por uma integração de pagamento.</p><label>Motivo do estorno *<textarea required maxLength={500} value={reverseReason} onChange={event=>setReverseReason(event.target.value)} placeholder="Descreva o motivo para o histórico"/></label><div className="stock-actions"><button className="button" disabled={reversing||!reverseReason.trim()}>{reversing?"Salvando…":"Confirmar estorno"}</button><button type="button" disabled={reversing} onClick={()=>setReverseId(null)}>Cancelar</button></div></form></Modal>}</>}
export function FinanceDetail({org,user}:{org:Organization;user:Identity}){const {id}=useParams(),api=service(org.id,user.csrf),cache=useQueryClient(),key=['school',user.id,org.id,'charge',id];const q=useQuery({queryKey:key,queryFn:({signal})=>api.read(`/charges/${id}`,detail,signal),enabled:!!id});if(q.isPending)return <Loading>Carregando…</Loading>;if(q.isError)return <div className="stock-page"><SchoolBack to="/martial-arts/finance">Voltar às cobranças</SchoolBack><Feedback title="Cobrança indisponível" error/></div>;return <div className="school-page stock-page"><PageHeading title={q.data.charge.description} description="Detalhes, histórico de pagamentos e correções autorizadas." /><SchoolBack to="/martial-arts/finance">Voltar às cobranças</SchoolBack>{org.permissions.includes('martial_arts.charges.manage') && !q.data.charge.cancelledAt && q.data.charge.kind !== 'store' && q.data.payments.length === 0 &&
  <CorrectCharge key={q.data.charge.revision} org={org} user={user} charge={q.data.charge} refresh={()=>cache.invalidateQueries({queryKey:['school',user.id,org.id]})}/>}
{org.permissions.includes('martial_arts.charges.manage') && manualKind.safeParse(q.data.charge.kind).success &&
  <ManualCharge org={org} user={user} template={q.data.charge} saved={()=>cache.invalidateQueries({queryKey:['school',user.id,org.id]})}/>}
<ChargeForm org={org} user={user} data={q.data} refresh={()=>cache.invalidateQueries({queryKey:['school',user.id,org.id]})}/></div>}

const kindNames: Record<string,string> = {
  recurring:"Mensalidades", enrollment:"Matrículas", exam:"Exames", store:"Loja", other:"Outras cobranças",
};
const report=z.object({
  daily:z.array(z.object({date:z.iso.date(), receivedCents:z.string(),payments:z.number().int()})),
  categories:z.array(z.object({kind:z.string(),receivedCents:z.string()})),
  receivedCents:z.string(),receivedTuitionCents:z.string(),receivedStoreCents:z.string(),outstanding:z.string(),overdue:z.string(),expectedReceivables:z.string(),cancelledCharges:z.number(),trend:z.array(z.object({month:z.string(),receivedCents:z.string()}))});
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

export function FinanceReport({ org, user }: { org: Organization; user: Identity }) {
  return <div className="school-page stock-page">
    <PageHeading title="Relatório financeiro" description="Recebimentos por tipo de cobrança, evolução e saldos."/>
    {org.permissions.includes("martial_arts.payments.read")&&<Cash org={org} user={user}/>}
    <FinancialInsights org={org} user={user}/>
  </div>;
}

function FinancialInsights({org,user,compact=false}:{org:Organization;user:Identity;compact?:boolean}) {
  const selection = useState<0 | 1>(0);
  const [editingDates,setEditingDates] = useState(false);
  const [start,setStart] = useState(()=>range("1m").from);
  const [end,setEnd] = useState(()=>range("1m").to);
  const [balance,setBalance] = useState(false);
  const [kind,setKind] = useState("");
  const [group,setGroup] = useState("auto");
  function preset(key: Parameters<typeof range>[0]) {
    const dates = range(key);
    setEditingDates(false);
    setStart(dates.from);
    setEnd(dates.to);
  }
  const valid = Boolean(start && end && start <= end);
  const query = useQuery({
    queryKey: ["school", user.id, org.id, "financial-report", start, end, kind],
    enabled: valid,
    queryFn: ({ signal }) => service(org.id, user.csrf).read(
      "/financial-report?" + new URLSearchParams({ from: start, to: end, asOf: end, ...(kind ? {kind} : {}) }), report, signal),
  });
  const data = query.data;
  const span = (Date.parse(end)-Date.parse(start))/86400000;
  const yearly = span > 366 * 5;
  const daily = span <= 90 && (group === "day" || group === "auto" && span < 32);
  const buckets = new Map<string, { cents: bigint; payments: number }>();
  // Include empty days and months, keeping all financial arithmetic in integer cents.
  if (valid && data) {
    const cursor = new Date(start);
    if (yearly) cursor.setUTCMonth(0,1);
    if (!daily) cursor.setUTCDate(1);
    while (cursor.getTime() <= Date.parse(end)) {
      buckets.set(cursor.toISOString().slice(0,yearly ? 4 : daily ? 10 : 7),{cents:0n,payments:0});
      if (yearly) cursor.setUTCFullYear(cursor.getUTCFullYear()+1);
      else if (daily) cursor.setUTCDate(cursor.getUTCDate()+1);
      else cursor.setUTCMonth(cursor.getUTCMonth()+1);
    }
    for (const item of data.daily) {
      const entry = buckets.get(item.date.slice(0,yearly ? 4 : daily ? 10 : 7));
      if (entry) {
        entry.cents += BigInt(item.receivedCents);
        entry.payments += item.payments;
      }
    }
  }
  const points = Array.from(buckets,([date,entry])=>({
    label:yearly ? date : daily ? dayTick(date) : monthTick(date+"-01"), ...entry,
  }));
  const average = (cents: bigint, count: number) =>
    count ? (cents + BigInt(count) / 2n) / BigInt(count) : 0n;
  const monetaryPoint = (label: string, cents: bigint) => ({
    label, value: Number(cents), display: money(String(cents)),
  });
  let cumulative = 0n;
  const accumulated = points.map(point => {
    cumulative += point.cents;
    return monetaryPoint(point.label, cumulative);
  });
  const paid = points.filter(point => point.payments > 0);
  const payments = paid.reduce((count, point) => count + point.payments, 0);
  const note = periodLabel({from:start,to:end}) + (yearly ? " · Por ano" : daily ? " · Por dia" : " · Por mês");
  return <div className="school-page stock-page finance-report">
    <section className={compact ? "report-charts" : "school-panel report-charts"} aria-label="Indicadores financeiros">
    <div className="report-period" role="group" aria-label="Período do relatório">
      <button type="button" className="report-range" aria-expanded={editingDates}
        onClick={() => setEditingDates(open => !open)}>
        <CalendarRange size={15} aria-hidden="true"/>
        {valid ? periodLabel({from:start,to:end}) : "Editar período"}
        <ChevronDown size={14} aria-hidden="true"/>
      </button>
      <ChartFilter><select aria-label="Tipo de cobrança" value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="">Todos os tipos</option>{Object.entries(kindNames).map(([value,name])=><option key={value} value={value}>{name}</option>)}
      </select></ChartFilter>
      <ChartFilter calendar><select title="Agrupar por" aria-label="Agrupar por" value={yearly ? "year" : span>90 ? "month" : group} disabled={yearly} onChange={e=>setGroup(e.target.value)}>
            {yearly && <option value="year">Ano</option>}<option value="auto" disabled={span>90}>Auto</option><option value="day" disabled={span>90}>Por dia</option><option value="month">Por mês</option>
          </select></ChartFilter>
      {editingDates && <div className="report-dates">
      <div className="report-presets">
        {([["1m", "Este mês"], ["6m", "Últimos 6 meses"], ["year", "Este ano"]] as const).map(([key, label]) => {
          const dates = range(key);
          return <button key={key} type="button" aria-pressed={start === dates.from && end === dates.to}
            onClick={() => preset(key)}>{label}</button>;
        })}
      </div>
      <label>De<input type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
      <label>Até<input type="date" value={end} onChange={e => setEnd(e.target.value)} /></label>
      </div>}
    </div>
    {!valid ? <p role="alert">Informe as duas datas em ordem cronológica.</p> :
      query.isError ? <Feedback title="Relatório financeiro indisponível" error>
        <button className="button" onClick={() => void query.refetch()}>Tentar novamente</button>
      </Feedback> : !data ? <Loading>Carregando relatório…</Loading> : <>
        <dl className="report-totals">
          <div><dt>Recebido no período</dt><dd>{money(data.receivedCents)}</dd></div>
          <div><dt>Saldo pendente atual</dt><dd>{money(data.outstanding)}</dd></div>
          <div><dt>Vencido antes de {end.split("-").reverse().join("/")}</dt><dd>{money(data.overdue)}</dd></div>
          <div><dt>Recebíveis futuros</dt><dd>{money(data.expectedReceivables)}</dd></div>
        </dl>
        <DashboardCharts selection={selection} title={balance ? "Saldos em aberto" : "Origem dos recebimentos"}
          subtitle={balance ? "Saldo atual" : "Recebido"} groupTotal={money(balance ? data.outstanding : data.receivedCents)}
          groupControl={<div className="chart-switch" role="group" aria-label="Composição financeira">
            <button type="button" aria-pressed={!balance} onClick={()=>setBalance(false)}>Recebido</button>
            <button type="button" aria-pressed={balance} onClick={()=>setBalance(true)}>Em aberto</button>
          </div>}
          groups={balance ? [
            { label:"Vencido", value:Number(data.overdue),display:money(data.overdue) },
            { label:"A vencer", value:Number(data.expectedReceivables),display:money(data.expectedReceivables) },
          ] : data.categories.map(row=>({label:kindNames[row.kind] ?? row.kind,value:Number(row.receivedCents),display:money(row.receivedCents)}))}
          period="Evolução financeira" series={[
            {label:"Valor",displayTotal:money(data.receivedCents),note,points:points.map(p=>({
              label:p.label,value:Number(p.cents),display:money(String(p.cents)),
            }))},
            {label:"Pagamentos",note,points:points.map(p=>({label:p.label,value:p.payments}))},
          ]}/>
        {payments > 0 && <div className="overview-charts">
          <TrendCard kind="line" series={{
            label: "Recebimento acumulado", displayTotal: money(data.receivedCents),
            points: accumulated, note: "Soma dos recebimentos desde o início do período.",
          }}/>
          <TrendCard kind="bar" series={{
            label: "Ticket médio", displayTotal: money(String(average(cumulative, payments))),
            points: paid.map(p => monetaryPoint(p.label, average(p.cents, p.payments))),
            note: "Valor médio por pagamento. Apenas intervalos com pagamentos.",
          }}/>
        </div>}
        <small>Os recebimentos já descontam estornos. O tipo de cobrança filtra todo o relatório. As datas limitam os recebimentos. Os saldos em aberto são atuais, separados pelo vencimento em relação à data final.</small>
      </>}
    </section>
    {valid && !query.isError && data && (compact ? <Link className="button" to="/martial-arts/reports">Abrir relatório completo</Link> :
        <div className="report-breakdown">
          <section className="school-panel">
            <h2>Recebimentos por mês</h2>
            {data.trend.length ? <ul>{data.trend.map(row => <li key={row.month}>
              <span>{monthLabel.format(new Date(row.month + "-01T00:00:00Z"))}</span>
              <strong>{money(row.receivedCents)}</strong>

            </li>)}</ul> : <p className="school-empty-state">Nenhum pagamento recebido no período.</p>}
          </section>
          <section className="school-panel">
            <h2>Detalhes das cobranças</h2>
            <dl>
              <div><dt>Mensalidades recebidas</dt><dd>{money(data.receivedTuitionCents)}</dd></div>
              <div><dt>{org.permissions.includes("martial_arts.store.sales.read")?"Recebimentos da loja":"Loja · apenas cobranças de alunos"}</dt><dd>{money(data.receivedStoreCents)}</dd></div>
              <div><dt>Canceladas em todas as datas</dt><dd>{data.cancelledCharges}</dd></div>
            </dl>
          </section>
        </div>)}
  </div>;
}

type Bill=z.infer<typeof page>["items"][number];
type FinanceProps={org:Organization;user:Identity};
const schoolDay=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date());
const methods=Object.entries(paymentMethods).map(([key,name])=><option key={key} value={key}>{name}</option>);
function Batch({org,user,bills,clear}:FinanceProps&{bills:Bill[];clear:()=>void}){
 const cache=useQueryClient();
 const [id]=useState(()=>crypto.randomUUID());
 const [open,show]=useState(false),[busy,lock]=useState(false),[message,say]=useState("");
 const [day,date]=useState(schoolDay),[common,method]=useState("cash"),[payer,choose]=useState("");
 const [rows,set]=useState(()=>bills.map(b=>({charge:b.id,balance:Number(b.balanceCents),revision:b.revision,amountCents:Number(b.balanceCents),date:"",method:"",notes:null,reference:null})));
 const family=bills[0].payers.filter(p=>bills.every(b=>b.payers.some(v=>v.id===p.id)));
 const total=rows.reduce((sum,r)=>sum+r.amountCents,0);
 const invalid=rows.some(r=>r.amountCents<1||r.amountCents>r.balance)||!day||rows.length>100;
 function edit(i:number,value:Partial<typeof rows[number]>){set(old=>old.map((r,n)=>n===i?{...r,...value}:r))}
 async function submit(){
   if(busy||invalid||!confirm("Confirmar "+money(total)+" em "+rows.length+" cobranças?"))return;
   lock(true);
   try{
     await service(org.id,user.csrf).write("/payment-batches","POST",{id,confirmed:true,payer:payer||null,entries:rows.map(r=>({...r,date:r.date||day,method:r.method||common}))});
     await cache.invalidateQueries({queryKey:["school",user.id,org.id]});
     clear();
   }catch{say("Confirmação indisponível. Confira os saldos e o histórico antes de criar outro lote.");lock(false)}
 }
 return <div className="stock-actions"><button onClick={()=>show(true)}>Revisar recebimentos · {rows.length}</button><button onClick={clear}>Limpar seleção</button>
 {open&&<Modal drawer title="Revisar recebimentos" close={()=>show(false)} busy={busy}>
 <div className="school-form-grid"><label>Data comum<input type="date" value={day} onChange={e=>date(e.target.value)}/></label>
 <label>Método comum<select value={common} onChange={e=>method(e.target.value)}>{methods}</select></label>
 {family.length>0&&<label>Responsável financeiro<select value={payer} onChange={e=>choose(e.target.value)}><option value="">Recebimentos individuais</option>{family.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</div>
 {bills.map((b,i)=><section className="school-panel" key={b.id}><strong>{b.studentName}</strong><p>{b.description} · {dateLabel(b.dueDate)} · Saldo {money(b.balanceCents)}</p>
 <div className="school-form-grid"><label>Recebido (R$)<StoreMoneyInput cents={rows[i].amountCents} onChange={e=>{try{edit(i,{amountCents:parseStoreMoney(e.target.value)})}catch{edit(i,{amountCents:0})}}}/></label>
 <label>Data<input type="date" value={rows[i].date||day} onChange={e=>edit(i,{date:e.target.value})}/></label>
 <label>Método<select value={rows[i].method} onChange={e=>edit(i,{method:e.target.value})}><option value="">Comum</option>{methods}</select></label></div></section>)}
 {invalid&&<p role="alert">Informe data e valores positivos até o saldo. Limite de 100 cobranças.</p>}
 <p role="status">{message}</p><button className="button" disabled={busy||invalid} onClick={()=>void submit()}>Confirmar {money(total)}</button></Modal>}</div>
}

const expense=z.object({id:z.string(),revision:z.number(),description:z.string(),category:z.string(),date:z.string(),amountCents:z.string(),method:z.string().nullable(),notes:z.string().nullable(),reason:z.string().nullable(),rank:amount});
const distribution=z.array(z.object({name:z.string(),total:z.number()}));
const cashSchema=z.object({
 monthly:z.array(z.object({month:z.string(),issued:z.string(),incoming:z.string(),reversals:z.string(),expenses:z.string()})),
 partial:z.number(),modalities:distribution,plans:distribution,trials:z.object({requests:z.number(),converted:z.number()}),starts:z.array(z.object({month:z.string(),total:z.number()})),
 people:z.number(),enrollments:z.number(),newcomers:z.number(),paused:z.number(),ended:z.number(),
 contracted:z.string(),issued:z.string(),pending:z.string(),overdue:z.string(),discounts:z.string(),incoming:z.string(),store:z.string(),reversals:z.string(),expenses:z.string(),
 records:z.array(expense),batches:z.array(z.object({id:z.string(),count:z.number(),total:z.string(),recorded:z.string()}))
});
function Cash({org,user}:FinanceProps){
 const [from,start]=useState(schoolDay().slice(0,7)+"-01"),[to,end]=useState(schoolDay),[category,filter]=useState("");
 const [draft,edit]=useState<z.infer<typeof expense>|null>(null),[busy,lock]=useState(false),[message,say]=useState("");
 const api=service(org.id,user.csrf);
 const q=useQuery({queryKey:["school",user.id,org.id,"cash",from,to],queryFn:({signal})=>api.read("/cash-summary?"+new URLSearchParams({from,to}),cashSchema,signal)});
 const d=q.data;
 const outgoing=d?BigInt(d.expenses)+BigInt(d.reversals):0n;
 const manage=org.permissions.includes("martial_arts.payments.manage");
 const categories=Array.from(new Set(d?.records.map(r=>r.category)));
 function period(months:number){const today=schoolDay();const day=new Date(today.slice(0,7)+"-01");day.setUTCMonth(day.getUTCMonth()+1-months);start(day.toISOString().slice(0,10));end(today)}
 async function save(form:FormData){
   if(!draft||busy)return;
   lock(true);
   try{
     const fields=Object.fromEntries(form);
     await api.write("/expenses","POST",{id:draft.id,revision:draft.revision,description:fields.description,category:fields.category,method:fields.method||null,amountCents:parseStoreMoney(String(fields.amount)),date:fields.date,reason:fields.reason||null,notes:fields.notes||null});
     await q.refetch();edit(null);say("Despesa registrada.");
   }catch{say("Verifique valor, data e revisão do lançamento.")}finally{lock(false)}
 }
 return <section className="school-panel"><h2>Visão executiva</h2>
 <div className="stock-actions"><div className="cash-periods">{[1,3,6,12].map(n=><button key={n} onClick={()=>period(n)}>{n===1?"Este mês":n+" meses"}</button>)}</div>
 <label>De<input type="date" value={from} onChange={e=>start(e.target.value)}/></label><label>Até<input type="date" value={to} onChange={e=>end(e.target.value)}/></label></div>
 {q.isPending?<Loading>Consultando caixa…</Loading>:!d?<Feedback error title="Verifique o período ou tente novamente"/>:<>
 <p>Hoje · {d.people} alunos ativos · {d.enrollments} matrículas ativas · {d.paused} suspensas · {money(d.contracted)} em acordos mensais vigentes</p>
 <details><summary>Distribuição e evolução da escola</summary>
  <p>Alunos ativos por modalidade · {d.modalities.map(m=>m.name+" ("+m.total+")").join(" · ")||"Sem matrículas"}</p>
  <p>Acordos vigentes por plano · {d.plans.map(m=>m.name+" ("+m.total+")").join(" · ")||"Sem acordos"}</p>
  <p>Experimentais solicitadas no período · {d.trials.requests} solicitações, {d.trials.converted} conversões com matrícula vinculada</p>
  <h3>Movimentação mensal no período</h3>
  <p>Mensalidades pelo vencimento e caixa pela data do movimento. O valor contratado atual não é projetado no passado.</p>
  {d.monthly.length?d.monthly.map(s=><details key={s.month}><summary>{s.month} · caixa {money(String(BigInt(s.incoming)-BigInt(s.reversals)-BigInt(s.expenses)))}</summary>
    <p>Mensalidades emitidas {money(s.issued)} · Entradas {money(s.incoming)} · Estornos {money(s.reversals)} · Despesas {money(s.expenses)}</p>
  </details>):<p>Sem movimentações registradas no período.</p>}
  <p>Inícios registrados por mês · dados de entrada, sem reconstrução do número de alunos ativos no passado.</p>
  {d.starts.map(s=><p key={s.month}>{s.month} <meter max={Math.max(...d.starts.map(x=>x.total))} value={s.total} aria-label={"Matrículas em "+s.month}/> {s.total}</p>)}
 </details>
 <p>No período · {d.newcomers} primeiras matrículas · {d.ended} encerramentos</p>
 <div className="school-form-grid">{[["Entradas",d.incoming],["Saídas",String(outgoing)],["Resultado de caixa",String(BigInt(d.incoming)-outgoing)]].map(([label,value])=><article className="school-panel" key={label}>{label}<h3>{money(value)}</h3></article>)}</div>
 <p>Loja nas entradas{!org.permissions.includes("martial_arts.store.sales.read")&&" (apenas cobranças de alunos)"} · {money(d.store)}. Saídas incluem {money(d.expenses)} em despesas e {money(d.reversals)} em estornos.</p>
 <p>Por vencimento no período · Mensalidades emitidas líquidas {money(d.issued)} · Descontos {money(d.discounts)} · Saldo atual {money(d.pending)}, dos quais {money(d.overdue)} vencidos. {d.partial} cobranças parcialmente pagas.</p>
 <details><summary>Lotes registrados · {d.batches.length}</summary>{d.batches.map(b=><p key={b.id}>{localDate.format(new Date(b.recorded))} · {b.count} pagamentos · {money(b.total)} · {b.id}</p>)}</details>
 <h3>Despesas pagas</h3>
 <div className="stock-actions"><label>Categoria<select value={category} onChange={e=>filter(e.target.value)}><option value="">Todas</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 {manage&&<button onClick={()=>{say("");edit({id:crypto.randomUUID(),revision:0,amountCents:"0",date:schoolDay(),category:"",method:null,description:"",notes:null,reason:null,rank:1})}}>Registrar despesa</button>}</div>
 {!d.records.length&&<p>Nenhuma despesa no período.</p>}
 {d.records.filter(r=>Number(r.rank)===1&&(!category||r.category===category)).map(r=><details key={r.id}><summary>{dateLabel(r.date)} · {r.category} · {r.description} · {money(r.amountCents)}</summary>
 {d.records.filter(v=>v.id===r.id).map(v=><p key={v.revision}>v{v.revision} · {dateLabel(v.date)} · {v.description} · {v.category} · {money(v.amountCents)} · {v.notes} {v.reason}</p>)}
 {manage&&<button onClick={()=>{say("");edit(r)}}>Corrigir</button>}</details>)}
 </>}
 {draft?<Modal drawer title={draft.revision?"Corrigir despesa":"Registrar despesa"} busy={busy} close={()=>edit(null)}>
 <form className="school-form-grid" onSubmit={e=>{e.preventDefault();void save(new FormData(e.currentTarget))}}>
 <label>Descrição<input required name="description" defaultValue={draft.description}/></label>
 <label>Categoria<input required name="category" list="expense-types" defaultValue={draft.category}/></label>
 <datalist id="expense-types">{[...new Set([...categories,"Aluguel","Energia","Água","Internet","Equipamentos","Limpeza","Professores","Marketing"])].map(v=><option key={v}>{v}</option>)}</datalist>
 <label>Valor (R$)<StoreMoneyInput required name="amount" cents={draft.amountCents}/></label>
 <label>Pagamento<input required type="date" name="date" max={schoolDay()} defaultValue={draft.date}/></label>
 <label>Método<select name="method" defaultValue={draft.method??""}><option value="">Não informado</option>{methods}</select></label>
 <label>Observação<input name="notes" defaultValue={draft.notes??""}/></label>
 {!!draft.revision&&<label>Justificativa<input name="reason" required/></label>}
 <button disabled={busy}>Salvar</button><p role="status">{message}</p></form></Modal>:<p role="status">{message}</p>}
 </section>
}
