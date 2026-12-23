import {Requirements} from "./journey";
import { useScope } from "./context";
import { Link } from 'react-router-dom';
import { Modal } from '../../components/modal';
import { useStudentSearch } from "./student-search";
import { FormDialog, SchoolTable, SchoolBack } from "./school-ui";
import {useEffect,useState} from 'react';
import {useForm} from 'react-hook-form';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import { Feedback, Loading, PageHeading } from '../../components/ui';
import {adminRequest,type Identity,type Organization} from '../../lib/auth-api';

const disciplineList=z.array(z.object({id:z.string(),name:z.string(),active:z.boolean(),revision:z.number()}));
const studentPage=z.object({items:z.array(z.object({id:z.string(),fullName:z.string(),status:z.string(),revision:z.number()})),hasNext:z.boolean(),page:z.number()});
const levelList=z.array(z.object({locked:z.boolean(),position:z.number().nullable(),id:z.string(),name:z.string(),displayOrder:z.number(),color:z.string().nullable(),minimumMonths:z.number().nullable(),minimumAttendance:z.number().nullable(),criteria:z.string().nullable(),active:z.boolean(),revision:z.number()}));
const history=z.object({current:z.object({levelId:z.string(),revision:z.number()}).nullable(),events:z.array(z.object({id:z.string(),previousLevelId:z.string().nullable(),newLevelId:z.string(),promotionDate:z.string(),instructorId:z.string().nullable(),examResult:z.string().nullable(),examId:z.string().nullable(),notes:z.string().nullable(),eventType:z.enum(['initial','promotion','correction']),createdAt:z.string()}))});
const instructorList=z.array(z.object({id:z.string(),name:z.string(),active:z.boolean(),revision:z.number()}));
const approvedExamList=z.array(z.object({id:z.string(),date:z.string()}));
const isoToday=new Date().toISOString().slice(0,10);
function get<T>(path:string,schema:z.ZodType<T>,signal?:AbortSignal){return adminRequest(path,{signal}).then(r=>r.json()).then(v=>schema.parse(v));}

const statuses = {
  training: 'Em período de treinamento', ready: 'Prazo mínimo atingido', maximum: 'Graduação máxima cadastrada',
  missing: 'Data de graduação não informada', review: 'Nível sem correspondência oficial',
};
const monthsLabel = (value: number) => value === 1 ? '1 mês' : value+' meses';
const shortDate = (date: string) => date.split('-').reverse().join('/');
const rosterResponse = z.object({
  total: z.number(), registered: z.number(), missing: z.number(), hasNext: z.boolean(),
  distribution: z.array(z.object({ discipline: z.string(), level: z.string().nullable(), count: z.number() })),
  items: z.array(z.object({
    studentId: z.uuid(), studentName: z.string(), disciplineId: z.uuid(), disciplineName: z.string(),
    tenure: z.object({ status: z.enum(["training","ready","maximum","missing","review"]), next: z.string().nullable(), due: z.string().nullable(),
      months: z.number().nullable(), elapsed: z.number().nullable(), remaining: z.number().nullable() }),
    levelName: z.string().nullable(), lastPromotion: z.string().nullable(),
    classes: z.array(z.string()), instructors: z.array(z.string()),
  })),
});
function GraduationRoster({ org, user, disciplines, select }: {
  org: Organization; user: Identity; disciplines: z.infer<typeof disciplineList>;
  select: (studentId: string, disciplineId: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: '', discipline: '', className: '', level: '', graduation: '', tenure: '', studentStatus: '' });
  const root = `/admin/martial-arts/${org.id}`;
  const params = new URLSearchParams({ page: String(page) });
  for (const [field, value] of Object.entries(filters)) if (value) params.set(field, value);
  const change = (field: keyof typeof filters, value: string) => {
    setFilters(current => ({ ...current, [field]: value, ...(field === 'discipline' ? { level: '' } : {}) }));
    setPage(1);
  };
  const roster = useQuery({
    queryKey: ['school', user.id, org.id, 'graduation-roster', page, filters],
    queryFn: ({ signal }) => get(root + '/progressions?' + params, rosterResponse, signal),
  });
  const levels = useQuery({
    queryKey: ['school', user.id, org.id, 'levels', filters.discipline],
    enabled: !!filters.discipline,
    queryFn: ({ signal }) => get(root + '/levels?discipline=' + filters.discipline, levelList, signal),
  });

  return <section className="stock-page" aria-label="Acompanhamento de graduações">
    <header className="school-section-heading"><h2>Alunos por modalidade</h2>
      <div className="stock-actions">
        <button aria-pressed={filters.tenure === 'ready'} onClick={() => change('tenure',filters.tenure === 'ready' ? '' : 'ready')}>
          {filters.tenure === 'ready' ? 'Mostrar todas as situações' : 'Ver alunos com prazo atingido'}
        </button>
        {org.permissions.includes('martial_arts.exams.read') && <Link className="button primary" to="/martial-arts/exams">Abrir exames</Link>}
      </div></header>
    <details className="belt-filters" open={window.matchMedia("(min-width: 768px)").matches}>
      <summary>Filtros de acompanhamento {Object.values(filters).filter(Boolean).length || ''}</summary>
    <div className="stock-section stock-form school-management-filters">
      <label>Buscar aluno<input type="search" maxLength={100} value={filters.search} onChange={e => change('search', e.target.value)}/></label>
      <label>Modalidade do acompanhamento<select value={filters.discipline} onChange={e => change('discipline', e.target.value)}>
        <option value="">Todas</option>{disciplines.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select></label>
      <label>Buscar turma<input type="search" maxLength={100} value={filters.className} onChange={e => change('className', e.target.value)}/></label>
      <label>Nível<select value={filters.level} disabled={!filters.discipline || !levels.data} onChange={e => change('level', e.target.value)}>
        <option value="">{filters.discipline ? 'Todos' : 'Selecione uma modalidade'}</option>
        {levels.data?.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select></label>
      <label>Registro de graduação<select value={filters.graduation} onChange={e => change('graduation', e.target.value)}>
        <option value="">Todos</option><option value="registered">Com graduação</option><option value="missing">Sem graduação</option>
      </select></label>
      <label>Situação da faixa<select value={filters.tenure} onChange={e=>change('tenure',e.target.value)}>
        <option value="">Todas</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Situação do aluno<select value={filters.studentStatus} onChange={e => change('studentStatus', e.target.value)}>
        <option value="">Todas</option><option value="active">Ativo</option><option value="inactive">Inativo</option>
        <option value="suspended">Suspenso</option><option value="former">Ex-aluno</option>
      </select></label>
    </div>
    </details>
    {roster.isPending ? <Loading>Carregando alunos e graduações…</Loading> : roster.isError
      ? <Feedback title="Acompanhamento indisponível" error/> : <>
        <p>{roster.data.total} alunos matriculados · {roster.data.registered} com graduação · {roster.data.missing} sem graduação.
          Um aluno pode contar nos dois grupos se estiver matriculado em modalidades diferentes.</p>
        {!!roster.data.distribution.length && <details><summary>Distribuição por modalidade e nível</summary>
          <ul>{roster.data.distribution.map((row, index) =>
            <li key={index}>{row.discipline} · {row.level ?? 'Sem graduação'} · {row.count}</li>)}</ul>
        </details>}
        {roster.data.items.length ? <SchoolTable label="Alunos matriculados" columns={['Aluno', 'Turma e professor', 'Graduação', 'Permanência', 'Situação', 'Ações']}>
          {roster.data.items.map(row => <tr key={row.studentId + ':' + row.disciplineId}>
            <td><strong>{row.studentName}</strong><br/>{row.disciplineName}</td>
            <td>{row.classes.join(', ') || '—'}<br/>{row.instructors.join(', ')}</td>
            <td>{row.levelName ?? 'Sem graduação'}{row.tenure.next && <> → {row.tenure.next}</>}
              {row.lastPromotion && <><br/>Desde {shortDate(row.lastPromotion)}</>}</td>
            <td>{row.tenure.elapsed === null ? '—' : row.tenure.elapsed === 1 ? '1 dia' : row.tenure.elapsed+' dias'}
              {row.tenure.months && <><br/>Mínimo de {monthsLabel(row.tenure.months)}</>}</td>
            <td><strong>{statuses[row.tenure.status]}</strong>
              {row.tenure.due && <><br/>{shortDate(row.tenure.due)}{row.tenure.remaining === 1 ? ' · 1 dia restante' : row.tenure.remaining ? ' · '+row.tenure.remaining+' dias restantes' : ''}</>}</td>
            <td><a className="button" href="#historico-graduacao" onClick={() => select(row.studentId, row.disciplineId)}>Abrir histórico</a></td>
          </tr>)}
        </SchoolTable> : <p>Nenhuma matrícula ativa corresponde aos filtros.</p>}
        <div className="stock-actions">
          <button disabled={page === 1} onClick={() => setPage(value => value - 1)}>Anterior</button>
          <span>Página {page}</span>
          <button disabled={!roster.data.hasNext} onClick={() => setPage(value => value + 1)}>Próxima</button>
        </div>
      </>}
  </section>;
}

export function ProgressionPage({org,user}:{org:Organization;user:Identity}){
 const root=`/admin/martial-arts/${org.id}`,client=useQueryClient(),[disciplineId,setDiscipline]=useState(''),context=useScope(),[studentId,setStudent]=useState(context.studentId),studentSearch=useStudentSearch(),[studentPageNo,setStudentPage]=useState(1),[notice,setNotice]=useState('');
 const ds=useQuery({queryKey:['school',user.id,org.id,'disciplines'],queryFn:({signal})=>get(root+'/disciplines',disciplineList,signal)}),ss=useQuery<z.infer<typeof studentPage>>({queryKey:['school',user.id,org.id,'students',studentPageNo,studentSearch.text],placeholderData:(data,previous)=>previous?.queryKey[1]===user.id && previous.queryKey[2]===org.id ? data : undefined,queryFn:({signal})=>get(`${root}/students?page=${studentPageNo}&search=${encodeURIComponent(studentSearch.text)}`,studentPage,signal)}),ls=useQuery({queryKey:['school',user.id,org.id,'levels',disciplineId],enabled:!!disciplineId,queryFn:({signal})=>get(`${root}/levels?discipline=${disciplineId}`,levelList,signal)}),is=useQuery({queryKey:['school',user.id,org.id,'instructors'],queryFn:({signal})=>get(root+'/instructors',instructorList,signal)}),h=useQuery({queryKey:['school',user.id,org.id,'progression',studentId,disciplineId],enabled:!!studentId&&!!disciplineId,queryFn:({signal})=>get(`${root}/students/${studentId}/progression?discipline=${disciplineId}`,history,signal)}),approvedExams=useQuery({queryKey:['school',user.id,org.id,'approved-exams',studentId,disciplineId],enabled:!!studentId&&!!disciplineId&&org.permissions.includes('martial_arts.exams.read'),queryFn:({signal})=>get(`${root}/students/${studentId}/approved-exams?discipline=${disciplineId}`,approvedExamList,signal)});
 if(ds.isPending||ss.isPending||is.isPending)return <Loading>Carregando graduações…</Loading>;if(ds.isError||ss.isError||is.isError)return <Feedback title="Graduações indisponíveis" error/>;
 return <div className="school-page stock-page"><PageHeading title="Graduações" description="Níveis, histórico e progressão por modalidade." />{org.permissions.includes("martial_arts.graduation.manage")&&org.permissions.includes("martial_arts.exams.read")&&(org.permissions.includes("martial_arts.content.manage")||org.permissions.includes("martial_arts.training.assigned.manage"))&&<Link className="button" to="/martial-arts/curricula?aba=exames">Preparação para exames</Link>}{!context.studentId&&<GraduationRoster org={org} user={user} disciplines={ds.data} select={(student,discipline)=>{
  setDiscipline(discipline);setStudent(student);
 }}/>}<label>Modalidade<select value={disciplineId} onChange={e=>{setDiscipline(e.target.value);setStudent(context.studentId)}}><option value="">Selecione</option>{ds.data.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>{disciplineId && ls.isError && <p role="alert">Não foi possível carregar os níveis da modalidade.</p>}{!context.studentId&&disciplineId&&ls.data&&<Levels key={disciplineId} org={org} user={user} disciplineId={disciplineId} levels={ls.data??[]} refresh={()=>client.invalidateQueries({queryKey:['school',user.id,org.id]})}/>}
 <h2 id="historico-graduacao">Histórico individual</h2>{studentSearch.field(() => { setStudentPage(1); setStudent("") })}<label>Aluno<select disabled={ss.isPlaceholderData} value={studentId} onChange={e=>setStudent(e.target.value)}><option value="">Selecione</option>{studentId&&!ss.data.items.some(s=>s.id===studentId)&&<option value={studentId}>Aluno selecionado</option>}{ss.data.items.map(s=><option key={s.id} value={s.id}>{s.fullName}</option>)}</select></label><div className="stock-actions"><button type="button" disabled={studentPageNo===1} onClick={()=>setStudentPage(p=>p-1)}>Alunos anteriores</button><span>Página {studentPageNo}</span><button type="button" disabled={!ss.data.hasNext} onClick={()=>setStudentPage(p=>p+1)}>Mais alunos</button></div>{studentId&&disciplineId&&(h.isPending?<Loading>Carregando histórico…</Loading>:h.isError?<Feedback title="Histórico indisponível" error/>:<><p>{h.data.current?`Graduação atual: ${ls.data?.find(x=>x.id===h.data.current?.levelId)?.name??'nível cadastrado'}`:'Sem graduação inicial registrada.'}</p><ol>{h.data.events.map(e=><li key={e.id}>{e.promotionDate} · {ls.data?.find(l=>l.id===e.newLevelId)?.name??'nível'} · {e.eventType==='initial'?'Graduação inicial':e.eventType==='correction'?'Correção':'Promoção'}{e.examId&&' · promoção confirmada em exame'}{e.examResult&&` · ${e.examResult}`}{e.notes&&` · ${e.notes}`}</li>)}</ol><Promotion org={org} user={user} studentId={studentId} disciplineId={disciplineId} current={h.data.current} levels={ls.data??[]} instructors={is.data} approvedExams={approvedExams.data??[]} canLinkExam={org.permissions.includes('martial_arts.exams.read')} saved={async()=>{setNotice('Graduação registrada.');await client.invalidateQueries({queryKey:['school',user.id,org.id,'progression',studentId,disciplineId]});await client.invalidateQueries({queryKey:['school',user.id,org.id,'approved-exams',studentId,disciplineId]});await client.invalidateQueries({queryKey:['school',user.id,org.id,'graduation-roster']});}}/></>)}<p role="status">{notice}</p></div>;
}
const beltColors = [
  ["Branca", "#ffffff"], ["Amarela", "#ffd600"], ["Laranja", "#f57c00"],
  ["Verde", "#2e7d32"], ["Azul", "#1565c0"], ["Marrom", "#795548"],
  ["Preta", "#000000"], ["Vermelha 1", "#c62828"], ["Vermelha 2", "#8e1522"],
  ["Roxa", "#6a1b9a"], ["Cinza", "#757575"],
] as const;

type LevelValues = {
  name: string; displayOrder: number; color: string; minimumMonths: number | null;
  minimumAttendance: number | null; criteria: string; active: boolean;
};

function emptyLevel(displayOrder: number): LevelValues {
  return { name: "", displayOrder, color: "", minimumMonths: null, minimumAttendance: null, criteria: "", active: true };
}

function Levels({org, user, disciplineId, levels, refresh}: {
  org: Organization; user: Identity; disciplineId: string; levels: z.infer<typeof levelList>; refresh: () => Promise<unknown>;
}) {
  const form = useForm<LevelValues>({ defaultValues: emptyLevel(levels.length) });
  const [notice, setNotice] = useState("");
  const [preset, setPreset] = useState("");
  const [duan, setDuan] = useState("1");
  const [suggestion, setSuggestion] = useState("");
  const color = form.watch("color");
  const isDuan = preset === "duan";
  const suggestedName = (value: string) => value ? value + "º Duan" : "";

  function suggest(name: string) {
    const current = form.getValues("name");
    if (!current.trim() || current === suggestion) form.setValue("name", name);
    setSuggestion(name);
  }

  function choose(value: string) {
    setPreset(value);
    if (value === "custom") {
      form.setValue("color", color || "#525862");
      return;
    }
    const belt = beltColors.find(([, hex]) => hex === value);
    form.setValue("color", belt?.[1] ?? "");
    suggest(value === "duan" ? suggestedName(duan) : belt?.[0] ?? "");
  }

  const submit = form.handleSubmit(async values => {
    setNotice("");
    try {
      await adminRequest(`/admin/martial-arts/${org.id}/levels`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify({ ...values, disciplineId, revision: 0, color: values.color || null,
          minimumMonths: values.minimumMonths || null, minimumAttendance: values.minimumAttendance || null,
          criteria: values.criteria || null }),
      });
      form.reset(emptyLevel(levels.length + 1));
      setDuan("1");
      setPreset("");
      setSuggestion("");
      setNotice("Nível cadastrado.");
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível cadastrar o nível.");
    }
  });

  const [target,setTarget] = useState<z.infer<typeof levelList>[number]>();
  const [busy,setBusy] = useState(false);
  const [editing,editRules]=useState<typeof target>();
  const locked = levels.some(level=>level.locked);
  const canManage = org.permissions.includes("martial_arts.graduation.manage");
  return <section className="school-panel level-panel">
    {editing&&<Requirements org={org} user={user} level={editing} close={()=>editRules(undefined)}/>}
    {target && <Modal drawer title={"Prazo · "+target.name} busy={busy} close={()=>setTarget(undefined)}>
      <form className="stock-form" onSubmit={async event=>{
        event.preventDefault();
        const months = Number(new FormData(event.currentTarget).get("months"));
        setBusy(true);
        try {
          await adminRequest('/admin/martial-arts/'+org.id+'/levels/'+target.id,{
            method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},
            body:JSON.stringify({disciplineId,name:target.name,displayOrder:target.displayOrder,color:target.color,
              revision:target.revision,minimumMonths:months,minimumAttendance:target.minimumAttendance,
              criteria:target.criteria,active:target.active}),
          });
          await refresh();
          setTarget(undefined);
        } catch(error) {setNotice(error instanceof Error ? error.message : 'Não foi possível alterar o prazo.');}
        finally {setBusy(false);}
      }}>
        <label>Prazo mínimo em meses<input type="number" required min={1} max={1200} name="months" defaultValue={target.minimumMonths ?? ''}/></label>
        <p>O novo prazo atualiza a previsão de todos os alunos desta faixa na modalidade. O histórico permanece igual.</p>
        {notice && <p role="alert">{notice}</p>}
        <button className="button primary" disabled={busy}>Salvar prazo</button>
      </form>
    </Modal>}
    <header className="school-section-heading">
      <h2>Níveis configurados</h2>
      {!locked && canManage && <FormDialog title="Adicionar nível">
        <form className="stock-form level-form" onSubmit={submit}>
          <div className="level-pair">
            <label>Cor da faixa
              <select value={preset} onChange={event => choose(event.target.value)}>
                <option value="">Sem cor</option>
                {beltColors.map(([name, hex]) => <option key={hex} value={hex}>{name}</option>)}
                <option value="duan">Duan (número)</option>
                <option value="custom">Personalizada</option>
              </select>
            </label>
            {isDuan ? <label>Número do Duan
              <input type="number" inputMode="numeric" min="1" step="1" required value={duan}
                onChange={event => { setDuan(event.target.value); suggest(suggestedName(event.target.value)); }}/>
            </label> : <label>Seletor de cor
              <input type="color" value={color || "#525862"} onChange={event => {
                setPreset("custom");
                form.setValue("color", event.target.value);
              }}/>
            </label>}
          </div>
          <div className="level-pair">
            <label>Nome do nível *<input required maxLength={120} {...form.register("name")}/></label>
            <label>Ordem *<input required type="number" min="0" {...form.register("displayOrder",{valueAsNumber:true})}/></label>
          </div>
          {isDuan && <small>O número do Duan é salvo no nome do nível.</small>}
          {suggestion && form.watch("name") !== suggestion &&
            <button type="button" className="button" onClick={() => form.setValue("name", suggestion)}>Usar nome “{suggestion}”</button>}
          <div className="level-pair">
            <label>Meses mínimos (orientativo)<input type="number" min="0" max="1200"
              {...form.register("minimumMonths",{setValueAs:v=>v === "" ? null : Number(v)})}/></label>
            <label>Presenças mínimas (orientativo)<input type="number" min="0"
              {...form.register("minimumAttendance",{setValueAs:v=>v === "" ? null : Number(v)})}/></label>
          </div>
          <label>Critérios<textarea maxLength={4000} {...form.register("criteria")}/></label>
          <label><input type="checkbox" {...form.register("active")}/> Ativo</label>
          <p role="status">{notice}</p>
          <button className="button primary" disabled={form.formState.isSubmitting}>Criar nível</button>
        </form>
      </FormDialog>}
    </header>
    {levels.length ? <ol className="level-list">{levels.map(level => <li key={level.id}>
      <span>{locked ? level.position ? level.position+'.' : '—' : (level.displayOrder+1)+'.'}</span>
      {level.color && <i style={{backgroundColor:level.color}} title={level.color} aria-label={level.color} role="img"/>}
      <div><strong>{level.name}</strong>
        {locked && <p>{!level.position ? 'Revisar · sem correspondência' : level.minimumMonths ? monthsLabel(level.minimumMonths) : 'Sem prazo definido'}</p>}
        {canManage && level.position !== null && level.minimumMonths !== null &&
          <button className="button" aria-label={'Alterar prazo de '+level.name} onClick={()=>{setNotice('');setTarget(level)}}>Alterar prazo</button>}
        {canManage&&level.active&&<button type="button" className="button" onClick={()=>editRules(level)}>Requisitos</button>}
      </div>{!level.active && <span>Inativo</span>}
    </li>)}</ol> : <p>Nenhum nível cadastrado para esta modalidade.</p>}
  </section>;
}
function Promotion({org,user,studentId,disciplineId,current,levels,instructors,approvedExams,canLinkExam,saved}:{org:Organization;user:Identity;studentId:string;disciplineId:string;current:{levelId:string;revision:number}|null;levels:z.infer<typeof levelList>;instructors:z.infer<typeof instructorList>;approvedExams:z.infer<typeof approvedExamList>;canLinkExam:boolean;saved:()=>Promise<void>}){const f=useForm<{newLevelId:string;promotionDate:string;instructorId:string;examId:string;examResult:string;notes:string;eventType:'initial'|'promotion'|'correction'}>({defaultValues:{newLevelId:'',promotionDate:isoToday,instructorId:'',examId:'',examResult:'',notes:'',eventType:current?'promotion':'initial'}}),[notice,setNotice]=useState('');useEffect(()=>{f.setValue('eventType',current?'promotion':'initial')},[current?.levelId,f]);return <FormDialog title={current?'Registrar promoção ou correção':'Registrar graduação inicial'}><form className="stock-form" onSubmit={f.handleSubmit(async v=>{try{await adminRequest(`/admin/martial-arts/${org.id}/progressions`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({...v,revision:current?.revision??0,studentId,disciplineId,instructorId:v.instructorId||null,examId:current&&v.eventType==='promotion'&&v.examId?v.examId:null,examResult:v.examResult||null,notes:v.notes||null,eventType:current?v.eventType:'initial'})});setNotice('Registro de graduação salvo.');await saved();}catch(e){setNotice(e instanceof Error?e.message:'Não foi possível registrar; atualize e tente novamente.');}})}><label>Novo nível *<select required {...f.register('newLevelId')}><option value="">Selecione</option>{levels.filter(l=>l.active && (!l.locked || l.position)).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Data *<input type="date" required {...f.register('promotionDate')}/></label><label>Professor responsável<select {...f.register('instructorId')}><option value="">Não informado</option>{instructors.filter(i=>i.active).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>{current&&<label>Tipo<select {...f.register('eventType')}><option value="promotion">Promoção</option><option value="correction">Correção registrada</option></select></label>}{current&&canLinkExam&&<label>Exame aprovado (opcional)<select {...f.register('examId')} disabled={f.watch('eventType')!=='promotion'}><option value="">Promoção sem exame</option>{approvedExams.map(exam=><option key={exam.id} value={exam.id}>{exam.date} · Exame aprovado</option>)}</select></label>}{current&&canLinkExam&&!approvedExams.length&&<p>Nenhum exame aprovado para este aluno e modalidade.</p>}<label>Resultado de exame (opcional)<input maxLength={500} {...f.register('examResult')}/></label><label>Observações<textarea maxLength={4000} placeholder="Informe a origem de uma graduação anterior ou o motivo da correção" {...f.register('notes')}/></label><p role="status">{notice}</p><button className="button">Confirmar graduação</button></form></FormDialog>}

const examsPage=z.object({items:z.array(z.object({id:z.string(),disciplineId:z.string(),date:z.string(),location:z.string().nullable(),notes:z.string().nullable(),revision:z.number()})),hasNext:z.boolean(),page:z.number()});
const examDetail=z.object({exam:z.object({id:z.string(),disciplineId:z.string(),date:z.string(),location:z.string().nullable(),notes:z.string().nullable(),revision:z.number()}),participants:z.array(z.object({studentId:z.string(),studentName:z.string(),result:z.enum(['pending','approved','not_approved','absent']),observations:z.string().nullable(),revision:z.number(),currentLevelId:z.uuid().nullable(),graduationRevision:z.number(),examPromotionRegistered:z.boolean()}))});
function ExamBatchPromotions({ org, user, data, refresh }: {
  org: Organization; user: Identity; data: z.infer<typeof examDetail>; refresh: () => Promise<unknown>;
}) {
  const root = `/admin/martial-arts/${org.id}`;
  const { exam } = data;
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<Record<string, string>>({});
  const levels = useQuery({ queryKey: ['school', user.id, org.id, 'levels', exam.disciplineId],
    queryFn: ({ signal }) => get(root + '/levels?discipline=' + exam.disciplineId, levelList, signal) });
  const approved = data.participants.filter(item => item.result === 'approved');
  const proposed = approved.filter(item => !item.examPromotionRegistered && targets[item.studentId]);

  return <FormDialog title="Graduação em lote">
    {levels.isPending ? <Loading>Carregando níveis…</Loading> : levels.isError
      ? <Feedback title="Níveis indisponíveis" error/> : <>
        <p>Registre os resultados do exame antes de escolher os níveis dos alunos aprovados.</p>
        {approved.length ? <SchoolTable label="Alunos aprovados" columns={['Aluno', 'Nível atual', 'Nível proposto', 'Retorno']}>
          {(preview ? proposed : approved).map(item => <tr key={item.studentId}>
            <td>{item.studentName}</td>
            <td>{levels.data.find(level => level.id === item.currentLevelId)?.name ?? 'Sem graduação'}</td>
            <td>{item.examPromotionRegistered ? 'Registrada' : preview
              ? levels.data.find(level => level.id === targets[item.studentId])?.name
              : <select aria-label={'Novo nível de ' + item.studentName} value={targets[item.studentId] ?? ''}
                  onChange={event => setTargets(current => ({ ...current, [item.studentId]: event.target.value }))}>
                  <option value="">Não incluir</option>
                  {levels.data.filter(level => level.active && (!level.locked || level.position) && level.id !== item.currentLevelId).map(level =>
                    <option key={level.id} value={level.id}>{level.name}</option>)}
                </select>}</td>
            <td>{results[item.studentId] ?? '—'}</td>
          </tr>)}
        </SchoolTable> : <p>Nenhum aluno aprovado neste exame.</p>}
        {message && <p role="status">{message}</p>}
        <div className="stock-actions">
          {preview ? <>
            <button type="button" disabled={busy} onClick={() => setPreview(false)}>Voltar à seleção</button>
            <button type="button" className="button" disabled={busy || !proposed.length} onClick={async () => {
              setBusy(true);
              setMessage('');
              try {
                const response = await adminRequest(`${root}/exams/${exam.id}/promotions`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
                  body: JSON.stringify({ items: proposed.map(item => ({
                    studentId: item.studentId, newLevelId: targets[item.studentId], revision: item.graduationRevision,
                  })) }),
                });
                const { results: outcomes } = z.object({ results: z.array(z.object({
                  studentId: z.uuid(), success: z.boolean(), message: z.string().optional(),
                })) }).parse(await response.json());
                setResults(Object.fromEntries(outcomes.map(item =>
                  [item.studentId, item.success ? 'Graduação registrada' : item.message ?? 'Confira a matrícula e o nível.'])));
                setPreview(false);
                setTargets({});
                await refresh();
              } catch (error) {
                setMessage(error instanceof Error ? error.message : 'Não foi possível registrar as graduações.');
              } finally { setBusy(false); }
            }}>Confirmar graduações</button>
          </> : <button type="button" className="button" disabled={!proposed.length || proposed.length > 50}
            onClick={() => setPreview(true)}>Revisar graduações ({proposed.length})</button>}
        </div>
        {proposed.length > 50 && <p role="alert">Selecione até 50 alunos por envio.</p>}
      </>}
  </FormDialog>;
}

export function ExamsPage({org,user}:{org:Organization;user:Identity}){const root=`/admin/martial-arts/${org.id}`,client=useQueryClient(),[page,setPage]=useState(1),[selected,setSelected]=useState<string|null>(null),[notice,setNotice]=useState(''),key=['school',user.id,org.id,'exams',page];const q=useQuery({queryKey:key,queryFn:({signal})=>get(`${root}/exams?page=${page}`,examsPage,signal)}),detailQuery=useQuery({queryKey:['school',user.id,org.id,'exam',selected],enabled:!!selected,queryFn:({signal})=>get(`${root}/exams/${selected}`,examDetail,signal)});const d=useQuery({queryKey:['school',user.id,org.id,'disciplines'],queryFn:({signal})=>get(root+'/disciplines',disciplineList,signal)});if(q.isPending||d.isPending)return <Loading>Carregando exames…</Loading>;if(q.isError||d.isError)return <Feedback title="Exames indisponíveis" error/>;return <div className="stock-page"><PageHeading title="Exames de graduação" description="Exames, participantes e resultados por modalidade." />{org.permissions.includes("martial_arts.graduation.manage")&&org.permissions.includes("martial_arts.exams.read")&&(org.permissions.includes("martial_arts.content.manage")||org.permissions.includes("martial_arts.training.assigned.manage"))&&<Link className="button" to="/martial-arts/curricula?aba=exames">Preparação para exames</Link>}<p role="status">{notice}</p>{org.permissions.includes('martial_arts.exams.manage')&&!selected&&<ExamCreate org={org} user={user} disciplines={d.data} refresh={()=>client.invalidateQueries({queryKey:['school',user.id,org.id,'exams']})} created={id=>setSelected(id)}/>} {selected&&<SchoolBack onClick={()=>setSelected(null)}>Voltar aos exames</SchoolBack>}{selected?(detailQuery.isPending?<Loading>Carregando exame…</Loading>:detailQuery.isError?<Feedback title="Exame indisponível" error/>:<><h2>{detailQuery.data.exam.date} · {d.data.find(x=>x.id===detailQuery.data.exam.disciplineId)?.name}</h2><p>{detailQuery.data.exam.location}</p>{detailQuery.data.participants.length ? <SchoolTable label="Participantes do exame" columns={["Aluno", "Resultado", "Observações"]}>{detailQuery.data.participants.map(p=><tr key={p.studentId}><td>{p.studentName}</td><td>{p.result === "approved" ? "Aprovado" : p.result === "pending" ? "Pendente" : p.result === "absent" ? "Ausente" : "Não aprovado"}</td><td>{p.observations || "—"}</td></tr>)}</SchoolTable> : <p>Nenhum participante registrado.</p>}{org.permissions.includes('martial_arts.exams.manage')&&<ParticipantForm org={org} user={user} examId={selected} disciplineId={detailQuery.data.exam.disciplineId} participants={detailQuery.data.participants} refresh={async()=>{await client.invalidateQueries({queryKey:['school',user.id,org.id,'exam',selected]});setNotice('Participação registrada.');}}/>}{org.permissions.includes('martial_arts.graduation.manage')&&<ExamBatchPromotions key={selected} org={org} user={user} data={detailQuery.data} refresh={()=>client.invalidateQueries({queryKey:['school',user.id,org.id]})}/>}</>):q.data.items.length?<SchoolTable label="Exames cadastrados" columns={["Data", "Modalidade", "Local", "Ações"]}>{q.data.items.map(e=><tr key={e.id}><td>{e.date.split("-").reverse().join("/")}</td><td>{d.data.find(x=>x.id===e.disciplineId)?.name ?? "—"}</td><td>{e.location || "—"}</td><td><button className="button" type="button" onClick={()=>setSelected(e.id)}>Abrir exame</button></td></tr>)}</SchoolTable>:<p>Nenhum exame cadastrado.</p>} {!selected&&<div className="stock-actions"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page}</span><button disabled={!q.data.hasNext} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>}</div>}
function ExamCreate({org,user,disciplines,refresh,created}:{org:Organization;user:Identity;disciplines:z.infer<typeof disciplineList>;refresh:()=>Promise<unknown>;created:(id:string)=>void}){const f=useForm<{disciplineId:string;date:string;location:string;notes:string}>({defaultValues:{disciplineId:'',date:isoToday,location:'',notes:''}}),[notice,setNotice]=useState('');return <FormDialog title="Novo exame"><form className="stock-form" onSubmit={f.handleSubmit(async v=>{try{const r=await adminRequest(`/admin/martial-arts/${org.id}/exams`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({...v,revision:0,location:v.location||null,notes:v.notes||null})});const response=z.object({id:z.string()}).parse(await r.json());await refresh();created(response.id);}catch(e){setNotice(e instanceof Error?e.message:'Não foi possível cadastrar o exame.');}})}><label>Modalidade *<select required {...f.register('disciplineId')}><option value="">Selecione</option>{disciplines.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Data *<input type="date" required {...f.register('date')}/></label><label>Local<input placeholder="Unidade ou sala, se aplicável" maxLength={300} {...f.register('location')}/></label><label>Observações<textarea maxLength={4000} {...f.register('notes')}/></label><p role="status">{notice}</p><button className="button">Criar exame</button></form></FormDialog>}
function ParticipantForm({org,user,examId,disciplineId,participants,refresh}:{org:Organization;user:Identity;examId:string;disciplineId:string;participants:z.infer<typeof examDetail>['participants'];refresh:()=>Promise<void>}){const f=useForm<{studentId:string;result:'pending'|'approved'|'not_approved'|'absent';observations:string}>({defaultValues:{studentId:'',result:'pending',observations:''}}),studentSearch=useStudentSearch(),[page,setPage]=useState(1),root=`/admin/martial-arts/${org.id}`,students=useQuery<z.infer<typeof studentPage>>({queryKey:['school',user.id,org.id,'students',page,studentSearch.text],placeholderData:(data,previous)=>previous?.queryKey[1]===user.id && previous.queryKey[2]===org.id ? data : undefined,queryFn:({signal})=>get(`${root}/students?page=${page}&search=${encodeURIComponent(studentSearch.text)}`,studentPage,signal)});if(students.isPending)return <Loading>Carregando alunos…</Loading>;if(students.isError)return <Feedback title="Alunos indisponíveis" error/>;return <FormDialog title="Registrar participante ou resultado"><form className="stock-form" onSubmit={f.handleSubmit(async v=>{try{await adminRequest(`${root}/exams/${examId}/participants`,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({...v,revision:participants.find(p=>p.studentId===v.studentId)?.revision??0,observations:v.observations||null})});f.reset();await refresh();}catch(e){f.setError('root',{message:e instanceof Error?e.message:'Não foi possível salvar.'});}})}>{studentSearch.field(() => { setPage(1); f.setValue("studentId", "") })}<label>Aluno matriculado na modalidade *<select disabled={students.isPlaceholderData} required {...f.register('studentId')}><option value="">Selecione</option>{students.data.items.filter(s=>s.status==='active').map(s=><option key={s.id} value={s.id}>{s.fullName}</option>)}</select></label><p>Modalidade do exame: {disciplineId}</p><div className="stock-actions"><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Alunos anteriores</button><span>Página {page}</span><button type="button" disabled={!students.data.hasNext} onClick={()=>setPage(p=>p+1)}>Mais alunos</button></div><label>Resultado<select {...f.register('result')}><option value="pending">Pendente</option><option value="approved">Aprovado</option><option value="not_approved">Não aprovado</option><option value="absent">Ausente</option></select></label><label>Observações<textarea maxLength={4000} {...f.register('observations')}/></label>{f.formState.errors.root&&<p role="alert">{f.formState.errors.root.message}</p>}<button className="button">Salvar participante</button></form></FormDialog>}
