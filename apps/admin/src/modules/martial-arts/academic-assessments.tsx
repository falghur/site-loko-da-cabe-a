import { useScope } from "./context";
import { Modal } from "../../components/modal";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Feedback, Input, Loading, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolStatus, SchoolTable, SchoolTabPanel, SchoolTabs } from "./school-ui";

type Scale = { type: "numeric"; min: number; max: number } | { type: "qualitative"; options: string[] };
type Criterion = { id: string; name: string; scale: Scale };
type Template = { id: string; name: string; description: string; disciplineId: string; classId: string | null; levelId: string | null; audience: "adult" | "child"; criteria: Criterion[]; active: boolean; revision: number };
type Assessment = { id: string; assessedOn: string; template: Template; results: Record<string, string | number>; feedback: string; internalNotes: string; published: boolean; revision: number };
type Options = { disciplines: Array<{ id: string; name: string }>; graduations: Array<{ id: string; disciplineId: string; name: string }>; classes: Array<{ id: string; disciplineId: string; name: string }> };

const blank = (): Template => ({ id: "", name: "", description: "", disciplineId: "", classId: null, levelId: null, audience: "adult", criteria: [], active: true, revision: 0 });
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await adminRequest(url, init);
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data && typeof data === "object" && "erro" in data ? String(data.erro) : "Não foi possível concluir a solicitação.");
  return data as T;
}

export function AcademicAssessmentsPage({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}/academic-assessments`;
  const client = useQueryClient();
  const [activeTab, setActiveTab] = useState(useScope().studentId?"individual":"templates");
  const [showModel, setShowModel] = useState(false);
  const [draft, setDraft] = useState(blank);
  const [discipline, setDiscipline] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateState, setTemplateState] = useState("all");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const options = useQuery({ queryKey: ["academic-options", org.id], queryFn: () => request<Options>(`/admin/martial-arts/${org.id}/academic-assessments/options`) });
  const templates = useQuery({ queryKey: ["academic-templates", org.id, discipline], enabled: !!discipline,
    queryFn: () => request<Template[]>(`${root}/templates?discipline=${encodeURIComponent(discipline)}`) });
  const currentTemplates = (templates.data ?? []).filter(item => {
    const query = templateSearch.trim().toLocaleLowerCase("pt-BR");
    return (templateState === "all" || (templateState === "active" ? item.active : !item.active)) && (!query || `${item.name} ${item.description}`.toLocaleLowerCase("pt-BR").includes(query));
  });
  const graduationOptions = (options.data?.graduations ?? []).filter(item => item.disciplineId === discipline);
  const classOptions = (options.data?.classes ?? []).filter(item => item.disciplineId === discipline);

  function updateCriterion(index: number, update: Partial<Criterion>) {
    setDraft(current => ({ ...current, criteria: current.criteria.map((item, position) => position === index ? { ...item, ...update } : item) }));
  }
  function moveCriterion(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= draft.criteria.length) return;
    setDraft(current => { const criteria = [...current.criteria]; [criteria[index], criteria[next]] = [criteria[next], criteria[index]]; return { ...current, criteria }; });
  }
  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const { id, ...body } = draft;
      await request(`${root}/templates${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(body) });
      setShowModel(false); setNotice("Modelo salvo."); setDraft({ ...blank(), disciplineId: discipline }); await client.invalidateQueries({ queryKey: ["academic-templates", org.id] });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao salvar o modelo."); }
    finally { setBusy(false); }
  }
  function selectDiscipline(next: string) { setDiscipline(next); setDraft({ ...blank(), disciplineId: next }); setNotice(""); }

  if (options.isPending) return <Loading>Carregando modalidades e critérios…</Loading>;
  if (options.isError) return <Feedback title="Avaliações indisponíveis" error>Não foi possível carregar as opções acadêmicas.</Feedback>;
  const tabs = [{ id: "templates", label: "Modelos", count: templates.data?.length }, { id: "individual", label: "Avaliação individual" }];

  return <main className="school-page">
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    <PageHeading title="Avaliações e evolução" description="Configure critérios oficiais e registre avaliações do instrutor, com feedback publicado separado das notas internas." />
    <section className="school-panel"><label>Modalidade<Select value={discipline} onChange={event => selectDiscipline(event.target.value)}><option value="">Selecione uma modalidade</option>{options.data.disciplines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label></section>
    <SchoolTabs label="Avaliações" items={tabs} active={activeTab} onChange={setActiveTab} idPrefix="academic-assessments" />
    {notice && <p role="status" aria-live="polite">{notice}</p>}

    <SchoolTabPanel id="academic-assessments-panel-templates" tabId="academic-assessments-tab-templates" active={activeTab === "templates"}>
      {!discipline ? <p className="school-empty-state">Selecione uma modalidade para consultar ou editar modelos.</p> : <>
        {templates.isPending && <Loading>Carregando modelos…</Loading>}
        {templates.isError && <p role="alert">Não foi possível consultar os modelos desta modalidade.</p>}
        <div><Button className="primary" onClick={() => { setNotice(""); setDraft({ ...blank(), disciplineId: discipline }); setShowModel(true); }}>Novo modelo</Button></div>
        {showModel && <Modal drawer title={draft.id ? "Editar modelo" : "Novo modelo"} busy={busy} close={() => setShowModel(false)}>
          <p>Critérios vinculados à modalidade selecionada.</p>
          {notice && <p role="alert">{notice}</p>}
          <form onSubmit={event => void saveTemplate(event)}>
            <fieldset className="school-form-section"><legend>Escopo do modelo</legend>
              <div className="school-form-grid">
                <label>Nome<Input required maxLength={120} value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
                <label>Público<Select value={draft.audience} onChange={event => setDraft(current => ({ ...current, audience: event.target.value as Template["audience"] }))}><option value="adult">Adultos</option><option value="child">Crianças</option></Select></label>
                <label>Graduação opcional<Select value={draft.levelId ?? ""} onChange={event => setDraft(current => ({ ...current, levelId: event.target.value || null }))}><option value="">Todas</option>{graduationOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
                <label>Turma opcional<Select value={draft.classId ?? ""} onChange={event => setDraft(current => ({ ...current, classId: event.target.value || null }))}><option value="">Todas</option>{classOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
                <label className="school-form-wide">Descrição<Textarea maxLength={2000} rows={3} value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} /></label>
                <label className="school-check-label"><input type="checkbox" checked={draft.active} onChange={event => setDraft(current => ({ ...current, active: event.target.checked }))} /> Modelo disponível para novas avaliações</label>
              </div>
            </fieldset>
            <fieldset className="school-form-section"><legend>Critérios e escalas</legend>
              <p className="school-inline-note">A ordem abaixo é preservada em cada avaliação histórica.</p>
              {draft.criteria.map((item, index) => <fieldset key={item.id} className="school-panel assessment-criterion">
                <legend>Critério {index + 1}</legend>
                <div className="school-form-grid">
                  <label>Nome<Input required maxLength={120} value={item.name} onChange={event => updateCriterion(index, { name: event.target.value })} /></label>
                  <label>Escala<Select value={item.scale.type} onChange={event => updateCriterion(index, { scale: event.target.value === "numeric" ? { type: "numeric", min: 0, max: 10 } : { type: "qualitative", options: ["", ""] } })}><option value="numeric">Numérica</option><option value="qualitative">Qualitativa</option></Select></label>
                  {item.scale.type === "numeric" ? <>
                    <label>Valor mínimo<Input required type="number" min={-1000} max={1000} value={item.scale.min} onChange={event => item.scale.type === "numeric" && updateCriterion(index, { scale: { ...item.scale, min: Number(event.target.value) } })} /></label>
                    <label>Valor máximo<Input required type="number" min={-1000} max={1000} value={item.scale.max} onChange={event => item.scale.type === "numeric" && updateCriterion(index, { scale: { ...item.scale, max: Number(event.target.value) } })} /></label>
                  </> : <label className="school-form-wide">Opções qualitativas, uma por linha<Textarea required rows={3} value={item.scale.options.join("\n")} onChange={event => updateCriterion(index, { scale: { type: "qualitative", options: event.target.value.split("\n") } })} /></label>}
                </div>
                <div className="school-action-row"><Button type="button" disabled={index === 0} onClick={() => moveCriterion(index, -1)}>↑ Mover para cima</Button>
                  <Button type="button" disabled={index === draft.criteria.length - 1} onClick={() => moveCriterion(index, 1)}>↓ Mover para baixo</Button>
                  <Button type="button" onClick={() => setDraft(current => ({ ...current, criteria: current.criteria.filter((_, position) => position !== index) }))}>Remover critério</Button></div>
              </fieldset>)}
              <Button type="button" disabled={draft.criteria.length >= 30} onClick={() => setDraft(current => ({ ...current, criteria: [...current.criteria, { id: crypto.randomUUID(), name: "", scale: { type: "numeric", min: 0, max: 10 } }] }))}>Adicionar critério</Button>
            </fieldset>
            <div className="school-action-row"><Button className="primary" type="submit" disabled={busy || !draft.criteria.length}>Salvar modelo</Button>
              <Button type="button" onClick={() => setDraft({ ...blank(), disciplineId: discipline })}>Limpar formulário</Button></div>
          </form>
        </Modal>}
        <section className="school-panel">
          <div className="school-section-heading"><div><h2>Modelos cadastrados</h2><p>Modelos arquivados continuam disponíveis nos snapshots históricos.</p></div></div>
          <div className="school-filter-bar" aria-label="Filtros de modelos">
            <label>Buscar modelo<Input type="search" value={templateSearch} onChange={event => setTemplateSearch(event.target.value)} placeholder="Nome ou descrição" /></label>
            <label>Disponibilidade<Select value={templateState} onChange={event => setTemplateState(event.target.value)}><option value="all">Todos</option><option value="active">Ativos</option><option value="archived">Arquivados</option></Select></label>
          </div>
          {currentTemplates.length ? <SchoolTable label="Modelos de avaliação" columns={["Modelo", "Público e escopo", "Critérios", "Estado", "Ação"]}>{currentTemplates.map(item => <tr key={item.id}>
            <td><strong>{item.name}</strong><small>{item.description}</small></td>
            <td>{item.audience === "adult" ? "Adultos" : "Crianças"}<small>{graduationOptions.find(level => level.id === item.levelId)?.name ?? "Todas as graduações"} · {classOptions.find(value => value.id === item.classId)?.name ?? "Todas as turmas"}</small></td>
            <td>{item.criteria.length}</td><td><SchoolStatus tone={item.active ? "positive" : "neutral"}>{item.active ? "Ativo" : "Arquivado"}</SchoolStatus></td>
            <td><Button onClick={() => { setNotice(""); setDraft(item); setShowModel(true); }}>Editar</Button></td>
          </tr>)}</SchoolTable> : <p className="school-empty-state">{templateSearch || templateState !== "all" ? "Nenhum modelo corresponde a estes filtros." : "Nenhum modelo cadastrado."}</p>}
        </section>
      </>}
    </SchoolTabPanel>

    <SchoolTabPanel id="academic-assessments-panel-individual" tabId="academic-assessments-tab-individual" active={activeTab === "individual"}>
      {!discipline ? <p className="school-empty-state">Selecione uma modalidade para registrar avaliações individuais.</p> : <IndividualAssessmentEditor key={discipline} root={root} org={org} user={user} templates={templates.data ?? []} />}
    </SchoolTabPanel>
  </main>;
}

function IndividualAssessmentEditor({ root, org, user, templates }: { root: string; org: Organization; user: Identity; templates: Template[] }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [studentId, setStudentId] = useState(useScope().studentId);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [showAssessment, setShowAssessment] = useState(false);
  const [editing, setEditing] = useState<Assessment | null>(null);
  const [date, setDate] = useState("");
  const [results, setResults] = useState<Record<string, string | number>>({});
  const [feedback, setFeedback] = useState("");
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const students = useQuery({ queryKey: ["assessment-students", org.id, search, page], queryFn: () => request<{ students: Array<{ id: string; fullName: string }> }>(`${root}/options`).then(data => {
    const filtered = data.students.filter(item => item.fullName.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
    return { items: filtered.slice((page - 1) * 20, page * 20), hasNext: filtered.length > page * 20 };
  }) });
  const historyKey = ["individual-assessments", org.id, studentId];
  const history = useQuery({ queryKey: historyKey, enabled: !!studentId, queryFn: () => request<Assessment[]>(`${root}/students/${studentId}`) });
  const template = editing?.template ?? templates.find(item => item.id === selectedTemplate);
  function reset() { setEditing(null); setResults({}); setFeedback(""); setNotes(""); setDate(""); }
  async function mutate(url: string, method: string, body: unknown) {
    setBusy(true); setNotice("");
    try {
      await request(url, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(body) });
      setShowAssessment(false); reset(); await client.invalidateQueries({ queryKey: historyKey }); setNotice("Avaliação salva.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível salvar a avaliação."); }
    finally { setBusy(false); }
  }
  const stateTone = (item: Assessment) => item.published ? "positive" : "warning";

  return <div className="school-page">
    <section className="school-panel">
      <h2>Localizar aluno</h2>
      <div className="school-form-grid">
        <label>Buscar pelo nome<Input type="search" value={search} placeholder="Nome do aluno" onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
        <label>Aluno<Select value={studentId} onChange={event => { setStudentId(event.target.value); reset(); setSelectedTemplate(""); }}><option value="">Selecione</option>{studentId&&!students.data?.items.some(s=>s.id===studentId)&&<option value={studentId}>Aluno selecionado</option>}{students.data?.items.map(item => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></label>
      </div>
      {students.isPending && <Loading>Carregando alunos…</Loading>}
      {students.isError && <p role="alert">Não foi possível consultar alunos.</p>}
      <div className="school-action-row"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Alunos anteriores</Button><Button disabled={!students.data?.hasNext} onClick={() => setPage(page + 1)}>Próximos alunos</Button></div>
    </section>
    {studentId && <>
      <div><Button className="primary" onClick={() => { reset(); setNotice(""); setShowAssessment(true); }}>Nova avaliação individual</Button></div>
      {showAssessment && <Modal drawer title={editing ? "Corrigir avaliação" : "Nova avaliação individual"} busy={busy} close={() => { reset(); setShowAssessment(false); }}>
        <p>Notas internas ficam restritas à equipe autorizada.</p>
        <form onSubmit={event => { event.preventDefault(); if (!template) return; void mutate(editing ? `${root}/${editing.id}` : root, editing ? "PUT" : "POST",
          editing ? { results, feedback, internalNotes: notes, revision: editing.revision } : { studentId, templateId: template.id, templateRevision: template.revision, assessedOn: date, results, feedback, internalNotes: notes }); }}>
          {!editing && <div className="school-form-grid">
            <label>Modelo ativo<Select required value={selectedTemplate} onChange={event => { setSelectedTemplate(event.target.value); setResults({}); }}><option value="">Selecione</option>{templates.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
            <label>Data da avaliação<Input required type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
          </div>}
          {template && <fieldset className="school-form-section"><legend>Resultados por critério</legend>{template.criteria.map(criterion => <label key={criterion.id}>{criterion.name}
            {criterion.scale.type === "numeric" ? <Input required type="number" step={1} min={criterion.scale.min} max={criterion.scale.max} value={results[criterion.id] ?? ""} onChange={event => setResults(current => ({ ...current, [criterion.id]: Number(event.target.value) }))} /> :
              <Select required value={results[criterion.id] ?? ""} onChange={event => setResults(current => ({ ...current, [criterion.id]: event.target.value }))}><option value="">Selecione</option>{criterion.scale.options.map(option => <option key={option}>{option}</option>)}</Select>}
          </label>)}</fieldset>}
          <div className="school-form-grid">
            <label>Feedback compartilhado<Textarea maxLength={8000} rows={3} value={feedback} onChange={event => setFeedback(event.target.value)} /></label>
            <label>Notas internas do professor<Textarea maxLength={8000} rows={3} value={notes} onChange={event => setNotes(event.target.value)} /><small>Visíveis somente a pessoas autorizadas; não são enviadas ao portal do aluno.</small></label>
          </div>
          <div className="school-action-row"><Button type="submit" className="primary" disabled={busy || !template}>{editing ? "Salvar correção" : "Salvar rascunho"}</Button>{editing && <Button type="button" onClick={reset}>Cancelar correção</Button>}</div>
        </form>
        {notice && <p role="alert">{notice}</p>}
      </Modal>}
      {!showAssessment && notice && <p role="status">{notice}</p>}
      <section className="school-panel">
        <h2>Histórico de avaliações</h2>
        {history.isPending && <Loading>Carregando histórico…</Loading>}
        {history.isError && <p role="alert">Não foi possível consultar o histórico.</p>}
        {history.data?.length ? <SchoolTable label="Histórico individual de avaliações" columns={["Data", "Modelo registrado", "Visibilidade", "Ações"]}>{history.data.map(item => <tr key={item.id}>
          <td>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(`${item.assessedOn}T12:00:00`))}</td>
          <td>{item.template.name}<small>{item.template.criteria.length} critério(s) · snapshot histórico</small></td>
          <td><SchoolStatus tone={stateTone(item)}>{item.published ? "Compartilhada" : "Rascunho"}</SchoolStatus></td>
          <td><div className="school-table-actions"><Button disabled={busy} onClick={() => { setShowAssessment(true); setNotice(""); setEditing(item); setResults(item.results); setFeedback(item.feedback); setNotes(item.internalNotes); }}>Editar</Button>
            <Button className={item.published ? "" : "primary"} disabled={busy} onClick={() => void mutate(`${root}/${item.id}/visibility`, "PUT", { published: !item.published, revision: item.revision })}>{item.published ? "Retirar do portal" : "Publicar no portal"}</Button></div></td>
        </tr>)}</SchoolTable> : history.data?.length === 0 ? <p className="school-empty-state">Ainda não há avaliações para este aluno.</p> : null}
      </section>
    </>}
  </div>;
}
