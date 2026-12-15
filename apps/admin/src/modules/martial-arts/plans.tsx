import { useStudentSearch } from "./student-search";
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Feedback, Loading, PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { FormDialog, SchoolTable, formatBrl } from './school-ui';
import { StudentCombobox } from './student-combobox';
import { parseStoreMoney, StoreMoneyInput } from './store-money';

const amount = z.union([z.string(), z.number()]);
const plan = z.object({
  id: z.uuid(), name: z.string(), description: z.string(), priceCents: amount, intervalMonths: z.number(),
  active: z.boolean(), status: z.enum(['draft', 'active', 'archived']), availableForEnrollment: z.boolean(),
  audience: z.enum(['adult', 'children', 'both']), revision: z.number(), archivedAt: z.string().nullable(),
  modalities: z.array(z.object({ disciplineId: z.uuid(), name: z.string(), weeklyLessons: z.number().nullable() })),
  studentCount: z.number(),
});
const plans = z.object({ items: z.array(plan), page: z.number(), hasNext: z.boolean() });
const assignments = z.object({
  items: z.array(z.object({ id: z.uuid(), studentName: z.string(), planName: z.string(), agreedCents: amount,
    startsOn: z.string(), endsOn:z.string().nullable(),dueDay: z.number(), active: z.boolean(),
    modalities:z.array(z.object({disciplineId:z.uuid(),name:z.string(),weeklyLessons:z.number(),slots:z.array(z.object({className:z.string(),weekday:z.number(),startsAt:z.string(),endsAt:z.string()}))})) })),
  page: z.number(), hasNext: z.boolean(),
});
const disciplines = z.array(z.object({ id: z.uuid(), name: z.string(), fixed: z.boolean(), official: z.boolean() }));
type Plan = z.infer<typeof plan>;
type Discipline = z.infer<typeof disciplines>[number];
type Write = (path: string, body: object, method?: 'POST' | 'PUT') => Promise<void>;
type PlanAction = 'activate' | 'deactivate' | 'archive' | 'delete';
const actionLabels: Record<PlanAction, string> = {
  activate: 'Ativar', deactivate: 'Desativar', archive: 'Arquivar', delete: 'Excluir',
};

function PlanEditor({ title, source, editing = false, options, write }: {
  title: string; source?: Plan; editing?: boolean; options: Discipline[]; write: Write;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const known = new Set(options.map(option => option.id));
  const preserved = source?.modalities.filter(item => !known.has(item.disciplineId)) ?? [];
  const [selected, setSelected] = useState(() => source?.modalities
    .filter(item => known.has(item.disciplineId)).map(item => item.disciplineId) ?? []);
  const [allowances, setAllowances] = useState<Record<string, string>>(() => Object.fromEntries(
    source?.modalities.map(item => [item.disciplineId, item.weeklyLessons === null ? '' : String(item.weeklyLessons)]) ?? [],
  ));
  const duplicate = Boolean(source && !editing);
  const [status, setStatus] = useState<'draft'|'active'>(duplicate ? 'draft' : source?.status === 'active' ? 'active' : 'draft');
  const [available, setAvailable] = useState(!duplicate && source?.availableForEnrollment === true);
  return <FormDialog title={title}>
    <form className="stock-form" onSubmit={async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const field = (name: string) => String(data.get(name) ?? '').trim();
      setBusy(true);
      setMessage('');
      try {
        if (!selected.length) throw new Error('Selecione pelo menos uma modalidade.');
        await write(editing ? `/plans/${source?.id}` : '/plans', {
          revision: editing ? source?.revision : 0,
          name: field('name'), description: field('description'), priceCents: parseStoreMoney(field('price')),
          intervalMonths: Number(field('interval')), audience: field('audience'), status,
          availableForEnrollment: status === 'active' && available,
          modalities: selected.map(disciplineId => {
            const raw = field(`lessons:${disciplineId}`);
            const weeklyLessons = Number(raw);
            if (!/^\d+$/.test(raw) || !Number.isSafeInteger(weeklyLessons) || weeklyLessons < 1) {
              throw new Error('Informe a quantidade semanal de aulas para cada modalidade selecionada.');
            }
            return { disciplineId, weeklyLessons };
          }),
        }, editing ? 'PUT' : 'POST');
        setMessage('Plano salvo.');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Não foi possível salvar o plano.');
      } finally { setBusy(false); }
    }}>
      <label>Nome<input name="name" maxLength={120} defaultValue={duplicate ? `Cópia de ${source?.name}` : source?.name} required/></label>
      <label>Descrição<textarea name="description" maxLength={4000} defaultValue={source?.description}/></label>
      <label>Preço mensal (R$)<StoreMoneyInput name="price" cents={source?.priceCents} required/></label>
      <label>Intervalo em meses<input name="interval" type="number" min={1} max={120} step={1}
        defaultValue={source?.intervalMonths ?? 1} required/></label>
      <label>Público-alvo<select name="audience" defaultValue={source?.audience ?? 'adult'}>
        <option value="adult">Adultos</option><option value="children">Crianças e adolescentes</option><option value="both">Adultos e crianças</option>
      </select></label>
      <label>Situação<select name="status" value={status} onChange={event => {
        const next = event.target.value as typeof status;
        setStatus(next);
        if (next === 'draft') setAvailable(false);
      }}>
        <option value="draft">Rascunho</option><option value="active">Ativo</option>
      </select></label>
      <label><input name="availableForEnrollment" type="checkbox" checked={available} disabled={status === 'draft'}
        onChange={event => setAvailable(event.target.checked)}/>
        Disponível para novas matrículas</label>
      <fieldset><legend>Modalidades e aulas por semana</legend>
        {options.map(option => <label key={option.id}>
          <span><input type="checkbox" checked={selected.includes(option.id)} onChange={event => setSelected(current =>
            event.target.checked ? [...current, option.id] : current.filter(id => id !== option.id))}/>{option.name}</span>
          <input aria-label={`Aulas por semana — ${option.name}`} name={`lessons:${option.id}`} type="number" min={1} max={2147483647} step={1}
            disabled={!selected.includes(option.id)} value={allowances[option.id] ?? ''}
            onChange={event => setAllowances(current => ({ ...current, [option.id]: event.target.value }))}/>
        </label>)}
        {!options.length && <p>Nenhuma modalidade disponível para seleção.</p>}
        {!!preserved.length && <p>Vínculos históricos preservados: {preserved.map(item => item.name).join(', ')}. Modalidades fora do catálogo oficial não podem ser alteradas aqui.</p>}
      </fieldset>
      <button className="button" disabled={busy}>Salvar plano</button>
      <p role="status">{message}</p>
    </form>
  </FormDialog>;
}

function PlanLifecycleAction({ item, action, write }: { item: Plan; action: PlanAction; write: Write }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = actionLabels[action] + ' plano';
  return <FormDialog title={title}>
    <form className="stock-form" onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError('');
      try { await write(`/plans/${item.id}`, { action, revision: item.revision }, 'PUT'); }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível alterar o plano.'); }
      finally { setBusy(false); }
    }}>
      <p>{item.name}</p>
      {action === 'delete' && <p>A exclusão é definitiva. Planos com histórico de atribuição são preservados.</p>}
      {action === 'archive' && <p>O plano deixa de ficar disponível para novas matrículas. Atribuições e cobranças existentes permanecem acessíveis.</p>}
      {error && <p role="alert">{error}</p>}
      <button className="button" disabled={busy}>Confirmar {actionLabels[action].toLowerCase()}</button>
    </form>
  </FormDialog>;
}

export function PlansPage({ org, user }: { org: Organization; user: Identity }) {
  const cache = useQueryClient();
  const root = `/admin/martial-arts/${org.id}`;
  const key = ['school', user.id, org.id];
  const canManage = org.permissions.includes('martial_arts.plans.manage');
  const canReadStudents = org.permissions.includes('martial_arts.students.read');
  const [planPage, setPlanPage] = useState(1);
  const [kind, setKind] = useState<'all'|'individual'|'combined'>('all');
  const [audience, setAudience] = useState<'all'|'adult'|'children'|'both'>('all');
  const [planStatus, setPlanStatus] = useState<'all'|'draft'|'active'|'archived'>('all');
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [studentId, setStudentId] = useState('');
  const [message, setMessage] = useState('');
  const [assigning, setAssigning] = useState(false);
  const read = async <T,>(path: string, schema: z.ZodType<T>, signal: AbortSignal) =>
    schema.parse(await (await adminRequest(root + path, { signal })).json());
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  const write: Write = async (path, body, method = 'POST') => {
    await adminRequest(root + path, { method,
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf }, body: JSON.stringify(body),
    });
    await refresh();
  };
  const planList = useQuery({ queryKey: [...key, 'plans', planPage, kind, audience, planStatus],
    queryFn: ({ signal }) => read(`/plans?page=${planPage}&kind=${kind}&audience=${audience}&status=${planStatus}`, plans, signal) });
  const availablePlanList = useQuery({ queryKey: [...key, 'enrollment-plan-options'], enabled: canManage && canReadStudents,
    queryFn: ({ signal }) => read('/plans?page=1&kind=all&audience=all&status=active&availability=available', plans, signal) });
  const assignmentList = useQuery({ queryKey: [...key, 'student-plans', assignmentPage],
    queryFn: ({ signal }) => read(`/student-plans?page=${assignmentPage}`, assignments, signal) });
  const disciplineList = useQuery({ queryKey: [...key, 'plan-discipline-options'],
    enabled: org.permissions.includes('martial_arts.disciplines.read'),
    queryFn: ({ signal }) => read('/disciplines', disciplines, signal) });
  if (planList.isPending || assignmentList.isPending || (canManage && disciplineList.isPending) ||
      (canManage && canReadStudents && availablePlanList.isPending)) return <Loading>Carregando planos…</Loading>;
  if (planList.isError || assignmentList.isError || (canManage && canReadStudents && availablePlanList.isError)) return <Feedback title="Planos indisponíveis" error/>;
  const options = disciplineList.data?.filter(item => !item.fixed || item.official) ?? [];

  return <div className="school-page stock-page">
    <PageHeading title="Planos financeiros" description="Condições comerciais e planos atribuídos aos alunos." />
    {org.permissions.includes('martial_arts.charges.read') && <Link to="/martial-arts/finance">Abrir cobranças emitidas</Link>}
    <p>O valor acordado em cada atribuição permanece registrado mesmo após editar o preço do plano.</p>
    {canManage && <PlanEditor title="Criar plano" options={options} write={write}/>}
    {disciplineList.isError && <p role="alert">Modalidades indisponíveis no momento.</p>}
    <h2>Planos cadastrados</h2>
    <div className="school-filter-bar" aria-label="Filtros de planos">
      <label>Tipo<select value={kind} onChange={event => { setKind(event.target.value as typeof kind); setPlanPage(1); }}>
        <option value="all">Todos</option><option value="individual">Uma modalidade</option><option value="combined">Combinados</option>
      </select></label>
      <label>Público-alvo<select value={audience} onChange={event => { setAudience(event.target.value as typeof audience); setPlanPage(1); }}>
        <option value="all">Todos</option><option value="adult">Adultos</option><option value="children">Crianças e adolescentes</option><option value="both">Ambos</option>
      </select></label>
      <label>Situação<select value={planStatus} onChange={event => { setPlanStatus(event.target.value as typeof planStatus); setPlanPage(1); }}>
        <option value="all">Todas</option><option value="draft">Rascunhos</option><option value="active">Ativos</option><option value="archived">Arquivados</option>
      </select></label>
    </div>
    {planList.data.items.length ? <SchoolTable label="Planos cadastrados" columns={['Plano', 'Modalidades e aulas semanais', 'Preço', 'Público', 'Situação', 'Alunos', 'Ações']}>
      {planList.data.items.map(item => <tr key={item.id + ':' + item.revision}>
        <td>{item.name}</td><td>{item.modalities.length ? item.modalities.map(modality =>
          `${modality.name}: ${modality.weeklyLessons === null ? 'aulas/semana não definidas' : `${modality.weeklyLessons} aula(s)/semana`}`).join(' · ') : 'Modalidades não registradas'}</td>
        <td>{formatBrl(item.priceCents)}{item.intervalMonths === 1 ? ' / mês' : ` / ${item.intervalMonths} meses`}</td>
        <td>{item.audience === 'adult' ? 'Adultos' : item.audience === 'children' ? 'Crianças e adolescentes' : 'Ambos'}</td>
        <td>{item.status === 'archived' ? 'Arquivado' : item.status === 'active' ? `Ativo${item.availableForEnrollment ? ' · novas matrículas' : ' · indisponível'}` : 'Rascunho'}</td><td>{item.studentCount}</td>
        <td><div className="stock-actions">
          <FormDialog drawer={false} title="Ver plano">
            <h3>{item.name}</h3><p>{item.description || 'Sem descrição.'}</p>
            <p>{formatBrl(item.priceCents)} a cada {item.intervalMonths} mês(es).</p>
            <p>Público-alvo: {item.audience === 'adult' ? 'adultos' : item.audience === 'children' ? 'crianças e adolescentes' : 'adultos e crianças'}.</p>
            <p>Disponível para novas matrículas: {item.availableForEnrollment ? 'sim' : 'não'}.</p>
            <p>Modalidades: {item.modalities.length ? item.modalities.map(modality =>
              `${modality.name}: ${modality.weeklyLessons === null ? 'quantidade semanal não definida' : `${modality.weeklyLessons} aula(s) por semana`}`).join('; ') : 'não cadastradas'}.</p>
          </FormDialog>
          {canManage && <>
            {!item.archivedAt && <PlanEditor title="Editar plano" options={options} source={item} editing write={write}/>}
            <PlanEditor title="Duplicar plano" options={options} source={item} write={write}/>
            {!item.archivedAt && <>
              <PlanLifecycleAction item={item} action={item.active ? 'deactivate' : 'activate'} write={write}/>
              <PlanLifecycleAction item={item} action="archive" write={write}/>
            </>}
            {item.studentCount > 0 ? <small>Exclusão indisponível: há histórico de atribuição.</small> :
              <PlanLifecycleAction item={item} action="delete" write={write}/>}
          </>}
        </div></td>
      </tr>)}
    </SchoolTable> : <p>Nenhum plano cadastrado.</p>}
    <div className="stock-actions">
      <button disabled={planPage === 1} onClick={() => setPlanPage(page => page - 1)}>Planos anteriores</button>
      <span>Página {planPage}</span>
      <button disabled={!planList.data.hasNext} onClick={() => setPlanPage(page => page + 1)}>Próximos planos</button>
    </div>
    {canManage && canReadStudents && <FormDialog title="Atribuir plano a aluno">
      <form className="stock-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        setAssigning(true);
        setMessage('');
        try {
          if (!studentId) throw new Error('Selecione um aluno nos resultados.');
          await write('/student-plans', {
            studentId, planId: data.get('planId'), agreedCents: parseStoreMoney(String(data.get('agreed') ?? '')),
            startsOn: data.get('startsOn'), endsOn: data.get('endsOn') || null, dueDay: Number(data.get('dueDay')),
          });
          form.reset();
          setStudentId('');
          setMessage('Plano atribuído.');
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Não foi possível atribuir o plano.');
        } finally { setAssigning(false); }
      }}>
        <StudentCombobox organizationId={org.id} userId={user.id} value={studentId} onChange={setStudentId}/>
        <label>Plano<select name="planId" required><option value="">Selecione</option>
          {availablePlanList.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Valor acordado (R$)<StoreMoneyInput name="agreed" required/></label>
        <label>Início<input name="startsOn" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required/></label>
        <label>Fim opcional<input name="endsOn" type="date"/></label>
        <label>Dia de vencimento<input name="dueDay" type="number" min={1} max={28} defaultValue={10} required/></label>
        <button className="button" disabled={assigning}>Atribuir plano</button>
        <p role="status">{message}</p>
      </form>
    </FormDialog>}
    {org.permissions.includes('martial_arts.charges.manage') &&
      <GenerateCharge org={org} user={user} assignments={assignmentList.data.items} onDone={refresh}/>}
    <h2>Planos atribuídos</h2>
    {assignmentList.data.items.length ? <SchoolTable label="Contratos e planos financeiros" columns={['Aluno', 'Plano', 'Modalidades, aulas e horários', 'Valor acordado', 'Vigência', 'Dia de vencimento']}>
      {assignmentList.data.items.map(item => <tr key={item.id}>
        <td>{item.studentName}</td><td>{item.planName}</td><td>{item.modalities.length?item.modalities.map(modality=><p key={modality.disciplineId}><strong>{modality.name} · {modality.weeklyLessons}/semana</strong><br/>{modality.slots.map(slot=>`${slot.className} · ${['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'][slot.weekday]} ${slot.startsAt}–${slot.endsAt}`).join('; ')||'Horários não registrados.'}</p>):'Plano legado sem snapshot de modalidade e horário.'}</td><td>{formatBrl(item.agreedCents)}</td><td>{item.startsOn.split('-').reverse().join('/')}{item.endsOn?` a ${item.endsOn.split('-').reverse().join('/')}`:' em andamento'}</td><td>{item.dueDay}</td>
      </tr>)}
    </SchoolTable> : <p>Nenhum plano atribuído.</p>}
    <div className="stock-actions">
      <button disabled={assignmentPage === 1} onClick={() => setAssignmentPage(page => page - 1)}>Atribuições anteriores</button>
      <span>Página {assignmentPage}</span>
      <button disabled={!assignmentList.data.hasNext} onClick={() => setAssignmentPage(page => page + 1)}>Próximas atribuições</button>
    </div>
  </div>;
}

type AssignmentItem=z.infer<typeof assignments>['items'][number];
export function GenerateCharge({org,user,assignments,onDone}:{org:Organization;user:Identity;assignments:AssignmentItem[];onDone:()=>Promise<unknown>}){const studentSearch = useStudentSearch();
  const [message,setMessage]=useState('');const form=useForm<{studentPlanId:string;period:string;discount:string;discountReason:string}>({defaultValues:{studentPlanId:'',period:'',discount:'',discountReason:''}});return <FormDialog title="Gerar cobrança recorrente"><form className="stock-form" onSubmit={form.handleSubmit(async v=>{try{const response=await adminRequest(`/admin/martial-arts/${org.id}/charges/generate`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({studentPlanId:v.studentPlanId,periodStart:v.period+'-01',discountCents:parseStoreMoney(v.discount || '0'),discountReason:v.discountReason||null})});const result=z.object({created:z.boolean()}).parse(await response.json());setMessage(result.created?'Cobrança gerada.':'Cobrança deste período já existia.');await onDone();}catch(e){setMessage(e instanceof Error?e.message:'Falha ao gerar cobrança.');}})}>{studentSearch.field()}<label>Plano atribuído<select required {...form.register('studentPlanId')}><option value="">Selecione</option>{assignments.filter(a=>a.active && (a.id===form.watch("studentPlanId") || studentSearch.matches(a.studentName))).map(a=><option key={a.id} value={a.id}>{a.studentName} · {a.planName}</option>)}</select></label><label>Período<input type="month" required {...form.register('period')}/></label><label>Desconto (R$)<StoreMoneyInput {...form.register('discount')}/></label><label>Motivo do desconto<input maxLength={500} {...form.register('discountReason')}/></label><button className="button" disabled={form.formState.isSubmitting}>Gerar cobrança</button><p role="status">{message}</p></form></FormDialog>}
