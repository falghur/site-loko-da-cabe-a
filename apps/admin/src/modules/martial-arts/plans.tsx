import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Feedback, Loading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { FormDialog, SchoolTable, formatBrl } from './school-ui';
import { StudentCombobox } from './student-combobox';
import { parseStoreMoney, StoreMoneyInput } from './store-money';

const amount = z.union([z.string(), z.number()]);
const plan = z.object({
  id: z.uuid(), name: z.string(), description: z.string(), priceCents: amount, intervalMonths: z.number(),
  active: z.boolean(), revision: z.number(), archivedAt: z.string().nullable(),
  disciplineIds: z.array(z.uuid()), studentCount: z.number(),
});
const plans = z.object({ items: z.array(plan), page: z.number(), hasNext: z.boolean() });
const assignments = z.object({
  items: z.array(z.object({ id: z.uuid(), studentName: z.string(), planName: z.string(), agreedCents: amount,
    startsOn: z.string(), dueDay: z.number(), active: z.boolean() })),
  page: z.number(), hasNext: z.boolean(),
});
const disciplines = z.array(z.object({ id: z.uuid(), name: z.string() }));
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
  const unlisted = source?.disciplineIds.filter(id => !known.has(id)) ?? [];
  return <FormDialog title={title}>
    <form className="stock-form" onSubmit={async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const field = (name: string) => String(data.get(name) ?? '').trim();
      setBusy(true);
      setMessage('');
      try {
        await write(editing ? `/plans/${source?.id}` : '/plans', {
          revision: editing ? source?.revision : 0,
          name: field('name'), description: field('description'), priceCents: parseStoreMoney(field('price')),
          intervalMonths: Number(field('interval')), active: data.has('active'),
          disciplineIds: [...data.getAll('discipline').map(String), ...unlisted],
        }, editing ? 'PUT' : 'POST');
        setMessage('Plano salvo.');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Não foi possível salvar o plano.');
      } finally { setBusy(false); }
    }}>
      <label>Nome<input name="name" maxLength={120} defaultValue={source?.name} required/></label>
      <label>Descrição<textarea name="description" maxLength={4000} defaultValue={source?.description}/></label>
      <label>Preço (R$)<StoreMoneyInput name="price" cents={source?.priceCents} required/></label>
      <label>Intervalo em meses<input name="interval" type="number" min={1} max={120} step={1}
        defaultValue={source?.intervalMonths ?? 1} required/></label>
      <fieldset><legend>Modalidades aplicáveis</legend>
        {options.map(option => <label key={option.id}>
          <input type="checkbox" name="discipline" value={option.id} defaultChecked={source?.disciplineIds.includes(option.id)}/>
          {option.name}
        </label>)}
        {!options.length && <p>Nenhuma modalidade disponível para seleção.</p>}
        {!!unlisted.length && <p>Os vínculos com modalidades indisponíveis serão preservados.</p>}
      </fieldset>
      <label><input name="active" type="checkbox" defaultChecked={source?.active ?? true}/> Ativo</label>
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
      {action === 'archive' && <p>O plano deixa de aceitar novas atribuições. As anteriores permanecem acessíveis.</p>}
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
  const planList = useQuery({ queryKey: [...key, 'plans', planPage],
    queryFn: ({ signal }) => read(`/plans?page=${planPage}`, plans, signal) });
  const assignmentList = useQuery({ queryKey: [...key, 'student-plans', assignmentPage],
    queryFn: ({ signal }) => read(`/student-plans?page=${assignmentPage}`, assignments, signal) });
  const disciplineList = useQuery({ queryKey: [...key, 'plan-discipline-options'],
    enabled: org.permissions.includes('martial_arts.disciplines.read'),
    queryFn: ({ signal }) => read('/disciplines', disciplines, signal) });
  if (planList.isPending || assignmentList.isPending) return <Loading>Carregando planos…</Loading>;
  if (planList.isError || assignmentList.isError) return <Feedback title="Planos indisponíveis" error/>;
  const options = disciplineList.data ?? [];

  return <div className="stock-page">
    <h1>Planos financeiros</h1>
    {org.permissions.includes('martial_arts.charges.read') && <Link to="/martial-arts/finance">Abrir cobranças emitidas</Link>}
    <p>O valor acordado em cada atribuição permanece registrado mesmo após editar o preço do plano.</p>
    {canManage && <PlanEditor title="Criar plano" options={options} write={write}/>}
    {disciplineList.isError && <p role="alert">Modalidades indisponíveis no momento.</p>}
    <h2>Planos cadastrados</h2>
    {planList.data.items.length ? <SchoolTable label="Planos cadastrados" columns={['Plano', 'Valor', 'Intervalo', 'Situação', 'Alunos', 'Ações']}>
      {planList.data.items.map(item => <tr key={item.id + ':' + item.revision}>
        <td>{item.name}</td><td>{formatBrl(item.priceCents)}</td><td>{item.intervalMonths} mês(es)</td>
        <td>{item.archivedAt ? 'Arquivado' : item.active ? 'Ativo' : 'Inativo'}</td><td>{item.studentCount}</td>
        <td><div className="stock-actions">
          <FormDialog title="Ver plano">
            <h3>{item.name}</h3><p>{item.description || 'Sem descrição.'}</p>
            <p>{formatBrl(item.priceCents)} a cada {item.intervalMonths} mês(es).</p>
            <p>Modalidades: {item.disciplineIds.length ? item.disciplineIds.map(id =>
              options.find(option => option.id === id)?.name ?? 'Modalidade vinculada').join(', ') : 'Sem restrição por modalidade'}.</p>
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
          {planList.data.items.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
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
    {assignmentList.data.items.length ? <SchoolTable label="Planos atribuídos" columns={['Aluno', 'Plano', 'Valor acordado', 'Dia de vencimento']}>
      {assignmentList.data.items.map(item => <tr key={item.id}>
        <td>{item.studentName}</td><td>{item.planName}</td><td>{formatBrl(item.agreedCents)}</td><td>{item.dueDay}</td>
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
export function GenerateCharge({org,user,assignments,onDone}:{org:Organization;user:Identity;assignments:AssignmentItem[];onDone:()=>Promise<unknown>}){const [message,setMessage]=useState('');const form=useForm<{studentPlanId:string;period:string;discount:string;discountReason:string}>({defaultValues:{studentPlanId:'',period:'',discount:'',discountReason:''}});return <FormDialog title="Gerar cobrança recorrente"><form className="stock-form" onSubmit={form.handleSubmit(async v=>{try{const response=await adminRequest(`/admin/martial-arts/${org.id}/charges/generate`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({studentPlanId:v.studentPlanId,periodStart:v.period+'-01',discountCents:parseStoreMoney(v.discount || '0'),discountReason:v.discountReason||null})});const result=z.object({created:z.boolean()}).parse(await response.json());setMessage(result.created?'Cobrança gerada.':'Cobrança deste período já existia.');await onDone();}catch(e){setMessage(e instanceof Error?e.message:'Falha ao gerar cobrança.');}})}><label>Plano atribuído<select required {...form.register('studentPlanId')}><option value="">Selecione</option>{assignments.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.studentName} · {a.planName}</option>)}</select></label><label>Período<input type="month" required {...form.register('period')}/></label><label>Desconto (R$)<StoreMoneyInput {...form.register('discount')}/></label><label>Motivo do desconto<input maxLength={500} {...form.register('discountReason')}/></label><button className="button" disabled={form.formState.isSubmitting}>Gerar cobrança</button><p role="status">{message}</p></form></FormDialog>}
