import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Modal } from '../../components/modal';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { FormDialog } from './school-ui';

type Props = { org: Organization; user: Identity };
const kinds = {
  short: 'Texto curto', long: 'Texto longo', boolean: 'Sim ou não', single: 'Escolha única',
  multiple: 'Múltipla escolha', date: 'Data', number: 'Número',
};
const questionSchema = z.object({
  id: z.uuid(), label: z.string(), kind: z.enum(['short', 'long', 'boolean', 'single', 'multiple', 'date', 'number']),
  active: z.boolean(), required: z.boolean(), options: z.array(z.string()),
  condition: z.object({ questionId: z.uuid(), equals: z.union([z.boolean(), z.string()]) }).optional(),
});
type Question = z.infer<typeof questionSchema>;
const templateSchema = z.object({
  revision: z.number(), version: z.number(), publicEnabled: z.boolean(), policyApproved: z.boolean(), questions: z.array(questionSchema),
  privacyNotice: z.string(), retentionDays: z.number(),
});
type Template = z.infer<typeof templateSchema>;
const defaultQuestion = (): Question => ({ id: crypto.randomUUID(), label: '', kind: 'short', active: true, required: false, options: [] });

function starterQuestions(): Question[] {
  const question = (label: string, kind: Question['kind']): Question => ({ ...defaultQuestion(), label, kind });
  const follow = (label: string): Question[] => {
    const parent = question(label, 'boolean');
    return [parent, { ...question('Se sim, descreva apenas o necessário para adaptar a atividade.', 'long'),
      condition: { questionId: parent.id, equals: true } }];
  };
  return [
    question('Idade', 'number'), question('Dados do responsável, quando aplicável', 'short'),
    question('Contato para emergências', 'short'),
    ...follow('Já realizou alguma cirurgia relevante para a prática?'),
    ...follow('Há lesões atuais ou anteriores relevantes para a prática?'),
    ...follow('Há alguma limitação física relevante para a atividade?'),
    ...follow('Há alguma condição cardíaca ou respiratória relevante para a atividade?'),
    ...follow('Usa medicação que a escola precise considerar durante a atividade?'),
    ...follow('Recebeu alguma restrição médica relacionada à atividade física?'),
    ...follow('Sente dor ou desconforto recorrente durante a atividade?'),
    question('Outras precauções relevantes', 'long'), question('Experiência com artes marciais', 'short'),
    question('Outras atividades físicas', 'short'), question('Objetivos com o treino', 'long'),
    question('Observações adicionais', 'long'),
  ];
}

function request(org: Organization, user: Identity, path: string, options?: { method: string; body: object }) {
  return adminRequest(`/admin/martial-arts/${org.id}${path}`, options ? {
    method: options.method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
    body: JSON.stringify(options.body),
  } : undefined);
}

export function AssessmentSettings({ org, user }: Props) {
  const cache = useQueryClient();
  const key = ['school', user.id, org.id, 'assessment-template'];
  const template = useQuery({ queryKey: key, queryFn: async () =>
    z.object({ template: templateSchema.nullable() }).parse(await (await request(org, user, '/assessment-template')).json()).template });
  const [message, setMessage] = useState('');
  const [approving, setApproving] = useState(false);
  if (template.isPending) return <p role="status">Carregando questionário…</p>;
  if (template.isError) return <p role="alert">Questionário indisponível.</p>;
  const current = template.data;
  return <section className="school-panel">
    <h2>Questionário de avaliação inicial</h2>
    <p>{current ? `Versão ${current.version} · coleta pública ${current.publicEnabled ? 'habilitada' : 'desabilitada'}` : 'Nenhuma versão cadastrada.'}</p>
    <TemplateEditor key={current?.revision ?? 0} org={org} user={user} current={current} saved={async () => {
      setMessage('Nova versão salva. A coleta fica desabilitada até revisão da política.');
      await cache.invalidateQueries({ queryKey: key });
    }}/>
    {current && <FormDialog drawer={false} title={current.publicEnabled ? 'Desabilitar coleta pública' : 'Habilitar coleta pública'}>
      <form className="stock-form" onSubmit={async event => {
        event.preventDefault();
        const approved = new FormData(event.currentTarget).has('approved');
        const manualOnly = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'manual';
        setApproving(true);
        setMessage('');
        try {
          await request(org, user, '/assessment-collection', { method: 'PUT',
            body: { revision: current.revision, enabled: !current.publicEnabled && !manualOnly, policyApproved: approved },
          });
          await cache.invalidateQueries({ queryKey: key });
          setMessage('Configuração atualizada.');
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Não foi possível alterar a coleta.');
        } finally { setApproving(false); }
      }}>
        {!current.publicEnabled && !current.policyApproved && <label><input type="checkbox" name="approved" required/>
          A escola aprovou as perguntas, o aviso, a base legal, a retenção e os acessos desta versão.</label>}
        <button className="button" disabled={approving}>Confirmar alteração</button>
        {!current.publicEnabled && !current.policyApproved && <button className="button" value="manual" disabled={approving}>Aprovar somente registro presencial</button>}
      </form>
    </FormDialog>}
    {org.permissions.includes('martial_arts.assessments.erase') && <FormDialog drawer={false} title="Eliminar dados fora da retenção">
      <form className="stock-form" onSubmit={async event => {
        event.preventDefault();
        setApproving(true);
        try {
          const result = z.object({ erased: z.number() }).parse(await (await request(org, user, '/assessments/erase-expired',
            { method: 'POST', body: {} })).json());
          setMessage(`${result.erased} avaliações tiveram os dados eliminados.`);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Não foi possível eliminar os dados.');
        } finally { setApproving(false); }
      }}>
        <p>Respostas e precauções expiradas serão removidas. A trilha de auditoria será preservada.</p>
        <button className="button" disabled={approving}>Confirmar eliminação</button>
      </form>
    </FormDialog>}
    <p role="status">{message}</p>
  </section>;
}

function TemplateEditor({ org, user, current, saved }: Props & { current: Template | null; saved: () => Promise<void> }) {
  const [questions, setQuestions] = useState<Question[]>(current?.questions ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const update = (id: string, patch: Partial<Question>) => setQuestions(items => items.map(item => item.id === id ? { ...item, ...patch } : item));
  const move = (index: number, delta: number) => setQuestions(items => {
    const next = [...items];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    return next;
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await request(org, user, '/assessment-template', { method: 'PUT', body: {
        revision: current?.revision ?? 0, privacyNotice: fields.get('notice'), retentionDays: Number(fields.get('retention')),
        questions: questions.map(item => ({ ...item, options: item.options.map(option => option.trim()).filter(Boolean) })),
      } });
      await saved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a versão.');
    } finally { setBusy(false); }
  }

  return <FormDialog title="Editar questionário">
    <form className="stock-form" onSubmit={submit}>
      <label>Aviso de privacidade<textarea name="notice" maxLength={8000} defaultValue={current?.privacyNotice} required/></label>
      <label>Prazo de retenção em dias<input name="retention" type="number" min={1} max={3650} defaultValue={current?.retentionDays} required/></label>
      {!questions.length && <button type="button" onClick={() => setQuestions(starterQuestions())}>Carregar modelo editável</button>}
      {questions.map((item, index) => {
        const parents = questions.slice(0, index).filter(parent => parent.active && (parent.kind === 'boolean' || parent.kind === 'single'));
        const parent = parents.find(parent => parent.id === item.condition?.questionId);
        return <fieldset className="school-panel" key={item.id}><legend>Pergunta {index + 1}</legend>
          <label>Enunciado<input value={item.label} maxLength={250} required onChange={event => update(item.id, { label: event.target.value })}/></label>
          <label>Tipo<select value={item.kind} onChange={event => update(item.id, { kind: event.target.value as Question['kind'], options: [] })}>
            {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {['single', 'multiple'].includes(item.kind) && <label>Opções, uma por linha<textarea value={item.options.join('\n')}
            onChange={event => update(item.id, { options: event.target.value.split('\n') })}/></label>}
          <label><input type="checkbox" checked={item.active} onChange={event => update(item.id, { active: event.target.checked })}/> Ativa</label>
          <label><input type="checkbox" checked={item.required} onChange={event => update(item.id, { required: event.target.checked })}/> Obrigatória</label>
          <label>Mostrar somente se<select value={item.condition?.questionId ?? ''} onChange={event => {
            const source = parents.find(parent => parent.id === event.target.value);
            update(item.id, { condition: source ? { questionId: source.id, equals: source.kind === 'boolean' ? true : source.options[0] ?? '' } : undefined });
          }}><option value="">Sempre</option>{parents.map(parent => <option key={parent.id} value={parent.id}>{parent.label}</option>)}</select></label>
          {parent && <label>Resposta esperada<select value={String(item.condition?.equals ?? '')} onChange={event => update(item.id, {
            condition: { questionId: parent.id, equals: parent.kind === 'boolean' ? event.target.value === 'true' : event.target.value },
          })}>{parent.kind === 'boolean' ? <><option value="true">Sim</option><option value="false">Não</option></> :
            parent.options.filter(Boolean).map(option => <option key={option}>{option}</option>)}</select></label>}
          {item.condition && !parent && <p role="alert">A pergunta da condição deve estar ativa e vir antes desta.</p>}
          <div className="stock-actions">
            <button type="button" disabled={index === 0} onClick={() => move(index, -1)}>Subir pergunta</button>
            <button type="button" disabled={index === questions.length - 1} onClick={() => move(index, 1)}>Descer pergunta</button>
            <button type="button" onClick={() => setQuestions(items => items.filter(other => other.id !== item.id)
              .map(other => other.condition?.questionId === item.id ? { ...other, condition: undefined } : other))}>Retirar pergunta</button>
          </div>
        </fieldset>;
      })}
      <button type="button" disabled={questions.length >= 50} onClick={() => setQuestions(items => [...items, defaultQuestion()])}>Adicionar pergunta</button>
      {error && <p role="alert">{error}</p>}
      <button className="button" disabled={busy || !questions.length}>Salvar nova versão</button>
    </form>
  </FormDialog>;
}

const assessmentList = z.array(z.object({
  id: z.uuid(), version: z.number(), expiresAt: z.string(), submittedAt: z.string().nullable(),
  reviewedAt: z.string().nullable(), erasedAt: z.string().nullable(), linkActive: z.boolean(), needsInstructorReview: z.boolean(),
}));
const assessmentDetail = z.object({
  questions: z.array(questionSchema),
  answers: z.object({ answers: z.record(z.string(), z.union([z.string(), z.boolean(), z.number(), z.array(z.string())])),
    respondent: z.enum(['student', 'guardian']), acknowledgedVersion: z.number() }),
  precautions: z.string().nullable(),
});

export function InquiryAssessments({ org, user, inquiryId }: Props & { inquiryId: string }) {
  const cache = useQueryClient();
  const key = ['school', user.id, org.id, 'assessments', inquiryId];
  const path = `/inquiries/${inquiryId}/assessments`;
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<{ id: string; data: z.infer<typeof assessmentDetail>; needsInstructorReview: boolean } | null>(null);
  const records = useQuery({ queryKey: key, queryFn: async () =>
    assessmentList.parse(await (await request(org, user, path)).json()) });
  const manage = org.permissions.includes('martial_arts.assessments.manage');
  const review = org.permissions.includes('martial_arts.assessments.review');
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await work(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível concluir a operação.'); }
    finally { setBusy(false); }
  }

  return <section className="school-panel">
    <h2>Avaliação inicial</h2>
    {records.isPending ? <p role="status">Carregando avaliações…</p> : records.isError
      ? <p role="alert">Avaliações indisponíveis.</p> : <>
        {!records.data.length && <p>Avaliação não solicitada.</p>}
        {manage && <>
          <button type="button" className="button" disabled={busy} onClick={() => void act(async () => {
            const issued = z.object({ token: z.string() }).parse(await (await request(org, user, path, { method: 'POST', body: {} })).json());
            const origin = import.meta.env.VITE_MARTIAL_ARTS_ORIGIN || 'http://localhost:4322';
            setLink(new URL('/avaliacao/#t=' + issued.token, origin).href);
            await refresh();
          })}>{records.data.length ? 'Solicitar nova avaliação' : 'Gerar link individual'}</button>
          <ManualAssessment org={org} user={user} path={path} refresh={refresh}/>
        </>}
        {link && <label>Link individual para enviar ao aluno ou responsável
          <input type="text" readOnly value={link} onFocus={event => event.currentTarget.select()}/>
        </label>}
        <ul>{records.data.map(item => <li key={item.id}>
          <p>Versão {item.version} · {item.erasedAt ? 'Dados eliminados' : item.reviewedAt ? 'Revisada' :
            item.submittedAt ? 'Concluída' : item.linkActive ? 'Aguardando resposta' : 'Link encerrado'}
            {item.needsInstructorReview && ' · Precisa de revisão do instrutor'}</p>
          {manage && item.linkActive && <FormDialog drawer={false} title="Revogar link">
            <p>O formulário deixará de aceitar respostas com este link.</p>
            <button type="button" disabled={busy} onClick={() => void act(async () => {
              await request(org, user, path + '/' + item.id + '/revoke', { method: 'PUT', body: {} });
              setLink('');
              await refresh();
            })}>Confirmar revogação</button>
          </FormDialog>}
          {review && item.submittedAt && !item.erasedAt &&
            <button type="button" className="button" disabled={busy} onClick={() => void act(async () => {
              const data = assessmentDetail.parse(await (await request(org, user, path + '/' + item.id)).json());
              setSelected({ id: item.id, data, needsInstructorReview: item.needsInstructorReview });
            })}>Revisar respostas</button>}
        </li>)}</ul>
      </>}
    <p role="status">{message}</p>
    {selected && <Modal title="Revisar avaliação" close={() => { if (!busy) setSelected(null); }} busy={busy}>
      <p>Respondente: {selected.data.answers.respondent === 'guardian' ? 'Responsável' : 'Aluno'}</p>
      <dl>{selected.data.questions.map(question => {
        const answer = selected.data.answers.answers[question.id];
        if (answer === undefined) return null;
        return <div key={question.id}><dt>{question.label}</dt>
          <dd>{Array.isArray(answer) ? answer.join(', ') : typeof answer === 'boolean' ? answer ? 'Sim' : 'Não' : String(answer)}</dd></div>;
      })}</dl>
      <form className="stock-form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void act(async () => {
          await request(org, user, path + '/' + selected.id, { method: 'PUT',
            body: { precautions: fields.get('precautions'), needsInstructorReview: fields.has('review') } });
          setSelected(null);
          await refresh();
        });
      }}>
        <label>Precauções para a atividade<textarea name="precautions" maxLength={4000} defaultValue={selected.data.precautions ?? ''}/></label>
        <label><input type="checkbox" name="review" defaultChecked={selected.needsInstructorReview}/> Precisa de revisão do instrutor</label>
        {message && <p role="alert">{message}</p>}
        <button className="button" disabled={busy}>Salvar revisão</button>
      </form>
    </Modal>}
  </section>;
}

type Answer = string | boolean | number | string[];
function ManualAssessment({ org, user, path, refresh }: Props & { path: string; refresh: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  return <FormDialog title="Registrar avaliação presencial" control={{ open, onChange: setOpen }}>
    {open && <ManualAssessmentForm org={org} user={user} path={path} saved={async () => { await refresh(); setOpen(false); }}/>}
  </FormDialog>;
}

function ManualAssessmentForm({ org, user, path, saved }: Props & { path: string; saved: () => Promise<void> }) {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['school', user.id, org.id, 'assessment-template'],
    queryFn: async () => z.object({ template: templateSchema.nullable() })
      .parse(await (await request(org, user, '/assessment-template')).json()).template });
  if (query.isPending) return <p role="status">Carregando questionário…</p>;
  if (!query.data || !query.data.policyApproved) return <p>O questionário precisa de uma política aprovada.</p>;
  const visible: Question[] = [];
  const response: Record<string, Answer> = {};
  for (const item of query.data.questions) {
    if (!item.active || item.condition && response[item.condition.questionId] !== item.condition.equals) continue;
    visible.push(item);
    if (answers[item.id] !== undefined) response[item.id] = answers[item.id];
  }
  function saveAnswer(id: string, value: Answer) { setAnswers(current => ({ ...current, [id]: value })); }
  return <form className="stock-form" onSubmit={async event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      await request(org, user, path + '/manual', { method: 'POST',
        body: { answers: response, respondent: fields.get('respondent'), privacyAccepted: fields.has('privacy') } });
      await saved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível registrar a avaliação.');
    } finally { setBusy(false); }
  }}>
    {visible.map(question => <fieldset className="school-panel" key={question.id}><legend>{question.label}{question.required && ' (obrigatória)'}</legend>
      {question.kind === 'multiple' ? question.options.map(option => {
        const selected = Array.isArray(answers[question.id]) ? answers[question.id] as string[] : [];
        return <label key={option}><input type="checkbox" checked={selected.includes(option)} onChange={event =>
          saveAnswer(question.id, event.target.checked ? [...selected, option] : selected.filter(value => value !== option))}/>{option}</label>;
      }) : question.kind === 'boolean' || question.kind === 'single' ?
        <select aria-label={question.label} value={String(answers[question.id] ?? '')} required={question.required}
          onChange={event => saveAnswer(question.id, question.kind === 'boolean' && event.target.value ? event.target.value === 'true' : event.target.value)}>
          <option value="">Selecione</option>
          {question.kind === 'boolean' ? <><option value="true">Sim</option><option value="false">Não</option></> :
            question.options.map(option => <option key={option}>{option}</option>)}
        </select> : question.kind === 'long' ?
          <textarea aria-label={question.label} value={String(answers[question.id] ?? '')} maxLength={4000}
            required={question.required} onChange={event => saveAnswer(question.id, event.target.value)}/> :
          <input aria-label={question.label} value={String(answers[question.id] ?? '')} required={question.required} maxLength={250}
            type={question.kind === 'number' || question.kind === 'date' ? question.kind : 'text'} step="any"
            onChange={event => saveAnswer(question.id, question.kind === 'number' && event.target.value ? event.target.valueAsNumber : event.target.value)}/>}
    </fieldset>)}
    <label>Respondente<select name="respondent" required><option value="">Selecione</option>
      <option value="student">Aluno</option><option value="guardian">Responsável</option></select></label>
    <p>{query.data.privacyNotice}</p>
    <label><input type="checkbox" name="privacy" required/> O respondente tomou ciência do aviso de privacidade.</label>
    {message && <p role="alert">{message}</p>}
    <button className="button" disabled={busy}>Registrar respostas</button>
  </form>;
}

export function AssignedPrecautions({ org, user, subject, id }: Props & { subject: 'students' | 'inquiries'; id: string }) {
  const [open, setOpen] = useState(false);
  return <FormDialog drawer={false} title="Consultar precauções de treino" control={{ open, onChange: setOpen }}>
    {open && <AssignedPrecautionsContent org={org} user={user} subject={subject} id={id}/>}
  </FormDialog>;
}

function AssignedPrecautionsContent({ org, user, subject, id }: Props & { subject: 'students' | 'inquiries'; id: string }) {
  const [message, setMessage] = useState('');
  const [precautions, setPrecautions] = useState('');
  return <>
    <p>Use apenas as orientações necessárias para a atividade.</p>
    <button type="button" className="button" onClick={async () => {
      setPrecautions('');
      setMessage('Carregando…');
      try {
        const result = z.object({ precautions: z.string().nullable() }).parse(await (await request(
          org, user, `/${subject}/${id}/assessment-precautions`,
        )).json());
        setPrecautions(result.precautions ?? '');
        setMessage(result.precautions ? '' : 'Nenhuma orientação registrada.');
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Orientações indisponíveis.'); }
    }}>Abrir orientações</button>
    {precautions && <p>{precautions}</p>}
    <p role="status">{message}</p>
  </>;
}
