import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Feedback, Input, Loading, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolStatus, SchoolTable, SchoolTabPanel, SchoolTabs } from "./school-ui";

type Target = { disciplineId: string; graduationId: string; classId: string | null; disciplineName?: string; graduationName?: string; className?: string | null };
type Exercise = { id?: string; displayOrder?: number; name: string; instructions: string; sets: number | null; repetitions: number | null; durationSeconds: number | null; restSeconds: number | null; referencedMaterialId: string | null; materialTitle?: string | null; supervision: "independent" | "guardian" | "instructor" | "theoretical" };
type FormExercise = Omit<Exercise, "id" | "displayOrder" | "materialTitle">;
type Routine = { id: string; title: string; description: string; audience: "all" | "adult" | "child"; estimatedMinutes: number | null; weeklyFrequency: number | null; state: "draft" | "published" | "archived"; displayOrder: number; revision: number; targets: Target[]; exercises: Exercise[] };
type RoutineOptions = { disciplines: Array<{ id: string; name: string }>; graduations: Array<{ id: string; disciplineId: string; name: string }>; classes: Array<{ id: string; disciplineId: string; name: string }>; materials: Array<{ id: string; title: string; audience: string; targets: Target[] }> };
type Preview = { title: string; students: Array<{ id: string; name: string }>; studentCount: number };

const emptyExercise = (): FormExercise => ({ name: "", instructions: "", sets: null, repetitions: null, durationSeconds: null, restSeconds: null, referencedMaterialId: null, supervision: "independent" });
const root = (org: string) => `/admin/martial-arts/${encodeURIComponent(org)}/training-routines`;
const routineStates = { draft: "Rascunho", published: "Publicada", archived: "Arquivada" };
const audienceLabels = { all: "Todas as idades", adult: "Adultos", child: "Crianças" };
const supervisionLabels = { independent: "Prática independente", guardian: "Supervisão de responsável", instructor: "Supervisão de instrutor", theoretical: "Estudo teórico" };
const tone = (state: Routine["state"]) => state === "published" ? "positive" : state === "draft" ? "warning" : "neutral";

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await adminRequest(url, init);
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data && typeof data === "object" && "erro" in data ? String(data.erro) : "A solicitação não foi concluída.");
  return data as T;
}
const optionalNumber = (value: string) => value === "" ? null : Number(value);

export function TrainingRoutinesPage({ org, user }: { org: Organization; user: Identity }) {
  const api = root(org.id);
  const client = useQueryClient();
  const key = ["school", user.id, org.id, "training-routines"];
  const [activeTab, setActiveTab] = useState("list");
  const [editing, setEditing] = useState<Routine | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [audience, setAudience] = useState<Routine["audience"]>("all");
  const [estimatedMinutes, setEstimatedMinutes] = useState("");
  const [weeklyFrequency, setWeeklyFrequency] = useState("");
  const [targets, setTargets] = useState<Target[]>([]);
  const [exercises, setExercises] = useState<FormExercise[]>([emptyExercise()]);
  const [discipline, setDiscipline] = useState("");
  const [graduation, setGraduation] = useState("");
  const [classId, setClassId] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const list = useQuery({ queryKey: [...key, stateFilter], queryFn: () => request<{ items: Routine[] }>(`${api}${stateFilter ? `?state=${encodeURIComponent(stateFilter)}` : ""}`) });
  const options = useQuery({ queryKey: [...key, "options"], queryFn: () => request<RoutineOptions>(`${api}/options`) });
  const graduations = (options.data?.graduations ?? []).filter(item => item.disciplineId === discipline);
  const classes = (options.data?.classes ?? []).filter(item => item.disciplineId === discipline);
  const filtered = (list.data?.items ?? []).filter(item => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return !query || [item.title, item.description, ...item.targets.map(target => `${target.disciplineName ?? ""} ${target.graduationName ?? ""} ${target.className ?? ""}`)]
      .some(value => value.toLocaleLowerCase("pt-BR").includes(query));
  });

  function reset() {
    setEditing(null); setTitle(""); setDescription(""); setAudience("all"); setEstimatedMinutes(""); setWeeklyFrequency("");
    setTargets([]); setExercises([emptyExercise()]); setDiscipline(""); setGraduation(""); setClassId("");
  }
  function createNew() { reset(); setNotice(""); setActiveTab("editor"); }
  function edit(item: Routine) {
    setEditing(item); setTitle(item.title); setDescription(item.description); setAudience(item.audience);
    setEstimatedMinutes(item.estimatedMinutes === null ? "" : String(item.estimatedMinutes));
    setWeeklyFrequency(item.weeklyFrequency === null ? "" : String(item.weeklyFrequency));
    setTargets(item.targets.map(({ disciplineId, graduationId, classId: targetClassId }) => ({ disciplineId, graduationId, classId: targetClassId })));
    setExercises(item.exercises.map(({ name, instructions, sets, repetitions, durationSeconds, restSeconds, referencedMaterialId, supervision }) => ({ name, instructions, sets, repetitions, durationSeconds, restSeconds, referencedMaterialId, supervision })));
    setDiscipline(item.targets[0]?.disciplineId ?? ""); setGraduation(""); setClassId(""); setNotice(""); setActiveTab("editor");
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      await request(`${api}${editing ? `/${editing.id}` : ""}`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify({ title, description, audience, estimatedMinutes: optionalNumber(estimatedMinutes), weeklyFrequency: optionalNumber(weeklyFrequency),
          displayOrder: editing?.displayOrder ?? list.data?.items.length ?? 0, targets, exercises, revision: editing?.revision ?? 0 }) });
      setNotice("Rascunho salvo."); reset(); setActiveTab("list"); await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível salvar a rotina."); }
    finally { setBusy(false); }
  }
  async function changeState(item: Routine, action: "publish" | "unpublish" | "archive") {
    setBusy(true); setNotice("");
    try {
      await request(`${api}/${item.id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ revision: item.revision }) });
      await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ação não concluída."); }
    finally { setBusy(false); }
  }
  async function duplicate(item: Routine) {
    setBusy(true); setNotice("");
    try {
      await request(`${api}/${item.id}/duplicate`, { method: "POST", headers: { "X-CSRF-Token": user.csrf } });
      await client.invalidateQueries({ queryKey: key }); setNotice("Cópia criada como rascunho; os materiais existentes foram apenas referenciados.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível duplicar."); }
    finally { setBusy(false); }
  }
  async function showPreview(item: Routine) {
    setPreview(null); setNotice("");
    try {
      const result = await request<{ students: Preview["students"]; studentCount: number }>(`${api}/${item.id}/preview-students`);
      setPreview({ title: item.title, ...result });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Prévia indisponível."); }
  }
  async function moveRoutine(item: Routine, direction: -1 | 1) {
    const rows = list.data?.items ?? [], index = rows.findIndex(row => row.id === item.id), next = index + direction;
    if (next < 0 || next >= rows.length) return;
    const ids = rows.map(row => row.id); [ids[index], ids[next]] = [ids[next], ids[index]];
    try {
      await request(`${api}/reorder`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ ids }) });
      await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ordem não alterada."); }
  }
  function updateExercise(index: number, patch: Partial<FormExercise>) { setExercises(current => current.map((item, position) => position === index ? { ...item, ...patch } : item)); }
  function moveExercise(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= exercises.length) return;
    setExercises(current => { const copy = [...current]; [copy[index], copy[next]] = [copy[next], copy[index]]; return copy; });
  }

  if (list.isPending || options.isPending) return <Loading>Carregando rotinas…</Loading>;
  if (list.isError || options.isError) return <Feedback title="Rotinas indisponíveis" error>Não foi possível carregar rotinas e opções de público.</Feedback>;

  const tabs = [{ id: "list", label: "Rotinas cadastradas", count: list.data.items.length }, { id: "editor", label: editing ? "Editar rascunho" : "Editor" }];
  const saveDisabled = !title.trim() || !targets.length || exercises.some(item => !item.name.trim() || !item.instructions.trim()) || editing?.state === "published";

  return <main className="school-page routine-reference">
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    <PageHeading title="Rotinas de treino" description="Organize exercícios ordenados e o público autorizado. A conclusão de treinos no portal continua autorrelatada e não substitui registros oficiais."
      actions={<Button className="primary" onClick={createNew}>Nova rotina</Button>} />
    <SchoolTabs label="Rotinas de treino" items={tabs} active={activeTab} onChange={setActiveTab} idPrefix="training-routines" />
    {notice && <p role="status" aria-live="polite">{notice}</p>}

    <SchoolTabPanel id="training-routines-panel-list" tabId="training-routines-tab-list" active={activeTab === "list"}>
      {preview && <section className="school-panel">
        <div className="school-section-heading"><div><h2>Prévia de acesso</h2><p>{preview.studentCount} aluno(s) atendem hoje aos critérios de <strong>{preview.title}</strong>.</p></div><Button onClick={() => setPreview(null)}>Fechar</Button></div>
        <details><summary>Ver alunos elegíveis ({preview.students.length})</summary>{preview.students.length ? <ul>{preview.students.map(student => <li key={student.id}>{student.name}</li>)}</ul> : <p>Nenhum aluno elegível no momento.</p>}</details>
      </section>}
      <section className="school-panel">
        <div className="school-section-heading"><div><h2>Rotinas cadastradas</h2><p>Rascunhos, publicações e público atual.</p></div></div>
        <div className="school-filter-bar" aria-label="Filtros de rotinas">
          <label>Buscar rotina<Input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Título, descrição ou público" /></label>
          <label>Estado<Select value={stateFilter} onChange={event => setStateFilter(event.target.value)}><option value="">Todas</option><option value="draft">Rascunhos</option><option value="published">Publicadas</option><option value="archived">Arquivadas</option></Select></label>
        </div>
        {filtered.length ? <SchoolTable label="Rotinas de treino" columns={["Rotina", "Estado", "Público autorizado", "Etapas", "Ações"]}>
          {filtered.map((item, index) => <tr key={item.id}>
            <td><strong>{item.title}</strong><small>{item.estimatedMinutes ? `${item.estimatedMinutes} min · ` : ""}{item.weeklyFrequency ? `${item.weeklyFrequency}× por semana` : "Frequência não definida"}</small></td>
            <td><SchoolStatus tone={tone(item.state)}>{routineStates[item.state]}</SchoolStatus></td>
            <td>{audienceLabels[item.audience]}<small>{item.targets.map(target => `${target.disciplineName ?? "Modalidade"} · ${target.graduationName ?? "Graduação"}${target.className ? ` · ${target.className}` : " · todas as turmas"}`).join("; ")}</small></td>
            <td>{item.exercises.length}</td>
            <td><div className="school-table-actions">
              <Button onClick={() => void showPreview(item)}>Ver elegíveis</Button>
              <Button disabled={busy} onClick={() => void duplicate(item)}>Duplicar</Button>
              <Button aria-label={`Mover ${item.title} para cima`} disabled={index === 0} onClick={() => void moveRoutine(item, -1)}>↑</Button>
              <Button aria-label={`Mover ${item.title} para baixo`} disabled={index === filtered.length - 1} onClick={() => void moveRoutine(item, 1)}>↓</Button>
              <Button disabled={item.state !== "draft"} onClick={() => edit(item)}>Editar</Button>
              {item.state === "draft" && <Button className="primary" disabled={busy} onClick={() => void changeState(item, "publish")}>Publicar</Button>}
              {item.state === "published" && <Button disabled={busy} onClick={() => void changeState(item, "unpublish")}>Retirar publicação</Button>}
              {item.state !== "archived" && <Button disabled={busy} onClick={() => void changeState(item, "archive")}>Arquivar</Button>}
            </div></td>
          </tr>)}
        </SchoolTable> : <p className="school-empty-state">{search || stateFilter ? "Nenhuma rotina corresponde a estes filtros." : "Nenhuma rotina cadastrada."}</p>}
      </section>
    </SchoolTabPanel>

    <SchoolTabPanel id="training-routines-panel-editor" tabId="training-routines-tab-editor" active={activeTab === "editor"}>
      <form className="school-panel" onSubmit={event => void save(event)}>
        <div className="school-section-heading"><div><h2>{editing ? "Editar rascunho" : "Nova rotina"}</h2><p>Publicação e arquivamento continuam sujeitos às regras existentes.</p></div>
          {editing && <SchoolStatus tone={tone(editing.state)}>{routineStates[editing.state]}</SchoolStatus>}
        </div>
        <fieldset className="school-form-section"><legend>Informações gerais</legend>
          <div className="school-form-grid">
            <label>Título<Input value={title} maxLength={160} onChange={event => setTitle(event.target.value)} required /></label>
            <label>Duração estimada (minutos)<Input type="number" min="1" max="1440" value={estimatedMinutes} onChange={event => setEstimatedMinutes(event.target.value)} /></label>
            <label>Frequência recomendada por semana<Input type="number" min="1" max="14" value={weeklyFrequency} onChange={event => setWeeklyFrequency(event.target.value)} /></label>
            <label className="school-form-wide">Descrição<Textarea value={description} maxLength={2000} rows={3} onChange={event => setDescription(event.target.value)} /></label>
          </div>
        </fieldset>
        <fieldset className="school-form-section"><legend>Público autorizado</legend>
          <div className="school-form-grid">
            <label>Faixa etária<Select value={audience} onChange={event => setAudience(event.target.value as Routine["audience"])}><option value="all">Todas as idades</option><option value="adult">Adultos</option><option value="child">Crianças</option></Select></label>
            <label>Modalidade<Select value={discipline} onChange={event => { setDiscipline(event.target.value); setGraduation(""); setClassId(""); }}><option value="">Selecione</option>{options.data.disciplines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
            <label>Graduação oficial<Select value={graduation} onChange={event => setGraduation(event.target.value)}><option value="">Selecione</option>{graduations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
            <label>Turma opcional<Select value={classId} onChange={event => setClassId(event.target.value)}><option value="">Todas as turmas</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
            <div className="school-action-row"><Button type="button" disabled={!discipline || !graduation || targets.some(target => target.disciplineId === discipline && target.graduationId === graduation && target.classId === (classId || null))}
              onClick={() => setTargets(current => [...current, { disciplineId: discipline, graduationId: graduation, classId: classId || null }])}>Adicionar combinação</Button></div>
          </div>
          {targets.length ? <ul className="school-record-list">{targets.map((target, index) => <li key={`${target.disciplineId}:${target.graduationId}:${target.classId}`}>
            <span>{options.data.disciplines.find(item => item.id === target.disciplineId)?.name} · {options.data.graduations.find(item => item.id === target.graduationId)?.name} · {target.classId ? options.data.classes.find(item => item.id === target.classId)?.name : "todas as turmas"}</span>
            <Button type="button" onClick={() => setTargets(current => current.filter((_, position) => position !== index))}>Remover</Button>
          </li>)}</ul> : <p className="school-empty-state">Adicione ao menos uma combinação de modalidade e graduação.</p>}
        </fieldset>
        <section className="school-form-section" aria-labelledby="routine-exercises-heading">
          <div className="school-section-heading"><div><h3 id="routine-exercises-heading">Exercícios ordenados</h3><p>As etapas ficam na ordem exibida; conclusão no portal não altera presença ou graduação.</p></div>
            <Button type="button" disabled={exercises.length >= 100} onClick={() => setExercises(current => [...current, emptyExercise()])}>Adicionar exercício</Button></div>
          {exercises.map((exercise, index) => <fieldset key={index} className="school-panel routine-exercise">
            <legend>Etapa {index + 1}</legend>
            <div className="school-form-grid">
              <label>Nome<Input value={exercise.name} maxLength={160} onChange={event => updateExercise(index, { name: event.target.value })} required /></label>
              <label>Supervisão necessária<Select value={exercise.supervision} onChange={event => updateExercise(index, { supervision: event.target.value as FormExercise["supervision"] })}><option value="independent">Prática independente</option><option value="guardian">Com supervisão de responsável</option><option value="instructor">Com supervisão de instrutor</option><option value="theoretical">Estudo teórico</option></Select></label>
              <label>Séries (opcional)<Input type="number" min="1" max="100" value={exercise.sets ?? ""} onChange={event => updateExercise(index, { sets: optionalNumber(event.target.value) })} /></label>
              <label>Repetições (opcional)<Input type="number" min="1" max="10000" value={exercise.repetitions ?? ""} onChange={event => updateExercise(index, { repetitions: optionalNumber(event.target.value) })} /></label>
              <label>Duração em segundos (opcional)<Input type="number" min="1" max="86400" value={exercise.durationSeconds ?? ""} onChange={event => updateExercise(index, { durationSeconds: optionalNumber(event.target.value) })} /></label>
              <label>Descanso em segundos (opcional)<Input type="number" min="0" max="86400" value={exercise.restSeconds ?? ""} onChange={event => updateExercise(index, { restSeconds: optionalNumber(event.target.value) })} /></label>
              <label className="school-form-wide">Instruções<Textarea value={exercise.instructions} maxLength={4000} rows={3} onChange={event => updateExercise(index, { instructions: event.target.value })} required /></label>
              <label className="school-form-wide">Material privado associado (opcional)<Select value={exercise.referencedMaterialId ?? ""} onChange={event => updateExercise(index, { referencedMaterialId: event.target.value || null })}><option value="">Sem material associado</option>{options.data.materials.map(item => <option key={item.id} value={item.id}>{item.title} · {item.audience}</option>)}</Select>
                <small>O material precisa cobrir o público e os alvos da rotina.</small></label>
            </div>
            <div className="school-action-row exercise-actions">
              <Button type="button" disabled={index === 0} onClick={() => moveExercise(index, -1)}>↑ Mover etapa para cima</Button>
              <Button type="button" disabled={index === exercises.length - 1} onClick={() => moveExercise(index, 1)}>↓ Mover etapa para baixo</Button>
              <Button type="button" disabled={exercises.length === 1} onClick={() => setExercises(current => current.filter((_, position) => position !== index))}>Remover etapa</Button>
            </div>
          </fieldset>)}
        </section>
        <div className="school-action-row"><Button className="primary" type="submit" disabled={busy || saveDisabled}>Salvar rascunho</Button>
          <Button type="button" onClick={() => { reset(); setActiveTab("list"); }}>Cancelar</Button></div>
      </form>
    </SchoolTabPanel>
  </main>;
}
