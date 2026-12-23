import { useScope } from "./context";
import { useStudentSearch } from "./student-search";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Heart, Medal, Shield, Star, Target, X } from "lucide-react";
import { Button, Feedback, Input, Loading, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { Modal } from "../../components/modal";
import { SchoolBack, SchoolStatus, SchoolTable, SchoolTabPanel, SchoolTabs } from "./school-ui";

type Rule = "manual" | "attendance" | "practice_days" | "graduation" | "multiple_modalities";
type Definition = { id: string; name: string; description: string; icon: string; disciplineId: string | null; audience: "all" | "adult" | "child"; rule: Rule; threshold: number; hidden: boolean; state: "draft" | "active" | "archived"; revision: number };
type AwardRecord = { id: string; definition: Definition; awardedOn: string; message: string; privateJustification: string; source: "manual" | "automatic"; revoked: boolean; revision: number };
type Option = { id: string; name: string };

const icons = { Award, Medal, Star, Shield, Heart, Target };
const iconLabels = { Award: "Distintivo", Medal: "Medalha", Star: "Estrela", Shield: "Escudo", Heart: "Coração", Target: "Alvo" };
// PortalApp renders text symbols instead of Lucide icons.
const portalSymbols: Record<string, string> = { Award: "✦", Medal: "✧", Star: "★", Shield: "⬡", Heart: "♥", Target: "◎" };

const blank = (): Definition => ({ id: "", name: "", description: "", icon: "Award", disciplineId: null, audience: "all", rule: "manual", threshold: 1, hidden: false, state: "draft", revision: 0 });
const ruleLabels: Record<Rule, string> = { manual: "Reconhecimento manual", attendance: "Presenças oficiais", practice_days: "Dias de prática registrados", graduation: "Graduações registradas", multiple_modalities: "Modalidades ativas" };
const audienceLabels = { all: "Todos", adult: "Adultos", child: "Crianças" };
const stateLabels = { draft: "Rascunho", active: "Ativa", archived: "Arquivada" };
const stateTone = (state: Definition["state"]) => state === "active" ? "positive" : state === "draft" ? "warning" : "neutral";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await adminRequest(url, init);
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data && typeof data === "object" && "erro" in data ? String(data.erro) : "Não foi possível concluir a solicitação.");
  return data as T;
}

export function AchievementsPage({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}/achievements`;
  const client = useQueryClient();
  const [activeTab, setActiveTab] = useState(useScope().studentId?"recognition":"catalog");
  const [editorOpen, setEditorOpen] = useState(false);
  const [correction, setCorrection] = useState<AwardRecord | null>(null);
  const [draft, setDraft] = useState(blank);
  const studentSearch = useStudentSearch();
  const [studentId, setStudentId] = useState(useScope().studentId);
  const [achievementId, setAchievementId] = useState("");
  const [awardedOn, setAwardedOn] = useState("");
  const [message, setMessage] = useState("");
  const [justification, setJustification] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [ruleFilter, setRuleFilter] = useState("all");
  const challenges=useQuery({queryKey:["achievements",org.id,"challenges"],queryFn:()=>request<Array<{id:string;title:string;total:number;target:number;ends:string}>>(root+"/challenges")});
  const definitions = useQuery({ queryKey: ["achievements", org.id], queryFn: () => request<Definition[]>(root + "/definitions") });
  const options = useQuery({ queryKey: ["achievement-options", org.id], queryFn: () => request<{ disciplines: Option[]; students: Array<{ id: string; fullName: string }> }>(`/admin/martial-arts/${org.id}/academic-assessments/options`) });
  const awards = useQuery({ queryKey: ["achievement-awards", org.id, studentId], enabled: !!studentId, queryFn: () => request<AwardRecord[]>(root + "/students/" + studentId) });
  const filteredDefinitions = (definitions.data ?? []).filter(item => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return (stateFilter === "all" || item.state === stateFilter) && (ruleFilter === "all" || item.rule === ruleFilter)
      && (!query || `${item.name} ${item.description}`.toLocaleLowerCase("pt-BR").includes(query));
  });

  function closeOverlay() {
    setEditorOpen(false);
    setCorrection(null);
    setNotice("");
  }

  async function mutate(url: string, method: string, body: unknown, success: string): Promise<boolean> {
    setBusy(true); setNotice("");
    try {
      await request(url, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(body) });
      await client.invalidateQueries({ queryKey: ["achievements", org.id] });
      await client.invalidateQueries({ queryKey: ["achievement-awards", org.id, studentId] });
      setNotice(success); return true;
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha na operação."); return false; }
    finally { setBusy(false); }
  }
  async function saveDefinition(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { id, ...body } = draft;
    if (await mutate(root + "/definitions" + (id ? "/" + id : ""), id ? "PUT" : "POST", body, "Conquista salva.")) {
      setDraft(blank()); setEditorOpen(false);
    }
  }
  async function grant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await mutate(root + "/awards", "POST", { studentId, achievementId, awardedOn, message, privateJustification: justification }, "Reconhecimento registrado.")) {
      setAchievementId(""); setMessage(""); setJustification("");
    }
  }
  async function correct(item: AwardRecord, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (await mutate(root + "/awards/" + item.id, "PUT", {
      revision: item.revision, revoked: values.get("revoked") === "on", awardedOn: String(values.get("awardedOn")),
      message: String(values.get("message")), privateJustification: String(values.get("privateJustification")),
    }, "Correção registrada.")) setCorrection(null);
  }

  if (definitions.isPending || options.isPending) return <Loading>Carregando conquistas e progresso…</Loading>;
  if (definitions.isError || options.isError) return <Feedback title="Conquistas indisponíveis" error>Não foi possível carregar o catálogo ou os registros oficiais.</Feedback>;
  const tabs = [{ id: "catalog", label: "Catálogo", count: definitions.data.length }, { id: "recognition", label: "Reconhecimento oficial" }];

  return <main className="school-page">
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    <PageHeading title="Conquistas verificadas" description="Regras usam registros oficiais. Reconhecimentos manuais exigem justificativa e permanecem auditados; não há recompensas autorrelatadas." />
    <details className="school-panel"><summary>Desafios coletivos</summary>
      <p>Cada participante conta uma vez no período. Sem classificação individual.</p>
      <form className="school-form-grid" onSubmit={async e=>{
        e.preventDefault();const form=e.currentTarget;const values=new FormData(form);
        if(await mutate(root+"/challenges","POST",{...Object.fromEntries(values),action:"create",target:Number(values.get("target"))},"Desafio criado."))form.reset();
      }}>
        <label>Título<Input required name="title" minLength={3} maxLength={110}/></label>
        <label>Participação<Select name="source"><option value="attendance">Chamada oficial</option><option value="events">Presença em evento</option><option value="assessments">Avaliação publicada</option><option value="awards">Reconhecimento oficial</option></Select></label>
        <label>Meta de participantes<Input required name="target" type="number" min={1} max={10000}/></label>
        <label>Início<Input required name="starts" type="date"/></label><label>Até<Input required name="ends" type="date"/></label>
        <Button disabled={busy} type="submit">Criar desafio</Button>
      </form>
      {challenges.isError && <p role="alert">Não foi possível consultar desafios.</p>}
      {challenges.data?.map(c=><p key={c.id}>{c.title} · {c.total}/{c.target} · até {c.ends.split("-").reverse().join("/")} <Button disabled={busy} onClick={()=>void mutate(root+"/challenges","POST",{action:"archive",id:c.id},"Desafio arquivado.")}>Arquivar</Button></p>)}
    </details>
    <SchoolTabs label="Gestão de conquistas" items={tabs} active={activeTab} onChange={setActiveTab} idPrefix="achievements" />
    {notice && !editorOpen && !correction && <p role="status" aria-live="polite">{notice}</p>}

    <SchoolTabPanel id="achievements-panel-catalog" tabId="achievements-tab-catalog" active={activeTab === "catalog"}>
      <section className="school-panel">
        <div className="school-section-heading"><div><h2>Catálogo</h2><p>Critérios e estado de cada conquista.</p></div>
          <Button className="primary" onClick={() => { setDraft(blank()); setNotice(""); setEditorOpen(true); }}>Nova conquista</Button></div>
        <div className="school-filter-bar" aria-label="Filtros de conquistas">
          <label>Buscar conquista<Input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome ou descrição" /></label>
          <label>Estado<Select value={stateFilter} onChange={event => setStateFilter(event.target.value)}><option value="all">Todos</option><option value="draft">Rascunho</option><option value="active">Ativas</option><option value="archived">Arquivadas</option></Select></label>
          <label>Fonte da regra<Select value={ruleFilter} onChange={event => setRuleFilter(event.target.value)}><option value="all">Todas</option>{Object.entries(ruleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
        </div>
        {filteredDefinitions.length ? <SchoolTable label="Catálogo de conquistas" columns={["Conquista", "Público e modalidade", "Regra oficial", "Visibilidade", "Estado", "Ação"]}>
          {filteredDefinitions.map(item => { const Icon = icons[item.icon as keyof typeof icons] ?? Award; return <tr key={item.id}>
            <td><strong><Icon size={18} aria-hidden="true" /> {item.name}</strong><small>{item.description}</small></td>
            <td>{audienceLabels[item.audience]}<small>{options.data.disciplines.find(value => value.id === item.disciplineId)?.name ?? "Todas as modalidades"}</small></td>
            <td>{ruleLabels[item.rule]}{item.rule !== "manual" && <small>Meta: {item.threshold}</small>}</td>
            <td>{item.hidden ? "Ocultar até conquistar" : "Visível no portal"}</td>
            <td><SchoolStatus tone={stateTone(item.state)}>{stateLabels[item.state]}</SchoolStatus></td>
            <td><Button onClick={() => { setDraft(item); setNotice(""); setEditorOpen(true); }}>Editar</Button></td>
          </tr>; })}
        </SchoolTable> : <p className="school-empty-state">{search || stateFilter !== "all" || ruleFilter !== "all" ? "Nenhuma conquista corresponde a estes filtros." : "Nenhuma conquista cadastrada."}</p>}
      </section>

      {editorOpen && <Modal drawer title={draft.id ? "Editar conquista" : "Nova conquista"} busy={busy} close={closeOverlay}>
        <form className="achievement-editor" onSubmit={event => void saveDefinition(event)}>
          <div className="school-form-grid">
            <label className="school-form-wide">Nome<Input required maxLength={120} value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
            <fieldset className="school-form-wide achievement-icons">
              <legend>Ícone</legend>
              <div>
                {Object.entries(icons).map(([key, Icon]) => (
                  <label key={key}>
                    <input type="radio" name="achievementIcon" value={key} checked={draft.icon === key}
                      onChange={() => setDraft(current => ({ ...current, icon: key }))} />
                    <Icon size={23} aria-hidden="true" />
                    {iconLabels[key as keyof typeof icons]}
                  </label>
                ))}
              </div>
              <small>Prévia no portal do aluno</small>
              <strong><span aria-hidden="true">{portalSymbols[draft.icon] ?? "✦"}</span> {draft.name.trim() || "Nome da conquista"}</strong>
            </fieldset>
            <label className="school-form-wide">Descrição<Textarea maxLength={2000} rows={3} value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} /></label>
            <label>Modalidade<Select value={draft.disciplineId ?? ""} disabled={draft.rule === "multiple_modalities"} onChange={event => setDraft(current => ({ ...current, disciplineId: event.target.value || null }))}><option value="">Todas</option>{options.data.disciplines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
            <label>Público<Select value={draft.audience} onChange={event => setDraft(current => ({ ...current, audience: event.target.value as Definition["audience"] }))}><option value="all">Todos</option><option value="adult">Adultos</option><option value="child">Crianças</option></Select></label>
            <label>Regra<Select value={draft.rule} onChange={event => setDraft(current => ({ ...current, rule: event.target.value as Rule, disciplineId: event.target.value === "multiple_modalities" ? null : current.disciplineId, threshold: event.target.value === "multiple_modalities" ? 2 : current.threshold }))}>{Object.entries(ruleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
            {draft.rule !== "manual" && <label>Meta<Input required type="number" min={draft.rule === "multiple_modalities" ? 2 : 1} max={100000} value={draft.threshold} onChange={event => setDraft(current => ({ ...current, threshold: Number(event.target.value) }))} /></label>}
            <label>Estado<Select value={draft.state} onChange={event => setDraft(current => ({ ...current, state: event.target.value as Definition["state"] }))}><option value="draft">Rascunho</option><option value="active">Ativa</option><option value="archived">Arquivada</option></Select></label>
            <label className="school-check-label"><input type="checkbox" checked={draft.hidden} onChange={event => setDraft(current => ({ ...current, hidden: event.target.checked }))} /> Ocultar até conquistar</label>
          </div>
          {notice && <p role="alert">{notice}</p>}
          <div className="school-action-row"><Button type="submit" className="primary" disabled={busy}>Salvar conquista</Button><Button type="button" disabled={busy} onClick={() => { setNotice(""); setDraft(blank()); }}>Limpar</Button></div>
        </form>
      </Modal>}
    </SchoolTabPanel>

    <SchoolTabPanel id="achievements-panel-recognition" tabId="achievements-tab-recognition" active={activeTab === "recognition"}>
      <section className="school-panel">
        <h2>Registrar reconhecimento manual</h2>
        <p>Concessões manuais exigem justificativa interna. Regras automáticas continuam baseadas em progresso oficial.</p>
        {studentSearch.field()}<label>Aluno<Select value={studentId} onChange={event => setStudentId(event.target.value)}><option value="">Selecione</option>{options.data.students.filter(item => item.id === studentId || studentSearch.matches(item.fullName)).map(item => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></label>
        {studentId && <form className="school-form-grid" onSubmit={event => void grant(event)}>
          <label>Conquista manual ativa<Select required value={achievementId} onChange={event => setAchievementId(event.target.value)}><option value="">Selecione</option>{definitions.data.filter(item => item.state === "active" && item.rule === "manual").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
          <label>Data<Input required type="date" value={awardedOn} onChange={event => setAwardedOn(event.target.value)} /></label>
          <label>Mensagem compartilhada<Textarea maxLength={2000} rows={3} value={message} onChange={event => setMessage(event.target.value)} /></label>
          <label>Justificativa interna<Textarea required minLength={5} maxLength={2000} rows={3} value={justification} onChange={event => setJustification(event.target.value)} /></label>
          <div className="school-action-row"><Button type="submit" className="primary" disabled={busy || !achievementId}>Registrar reconhecimento</Button></div>
        </form>}
      </section>
      {studentId && <section className="school-panel">
        <h2>Histórico oficial</h2>
        {awards.isPending && <Loading>Carregando histórico…</Loading>}
        {awards.isError && <p role="alert">Não foi possível consultar os reconhecimentos.</p>}
        {awards.data?.length ? <SchoolTable label="Histórico de conquistas do aluno" columns={["Conquista", "Data", "Origem", "Situação", "Correção"]}>{awards.data.map(item => <tr key={item.id}>
          <td><strong>{item.definition.name}</strong><small>{item.message}</small></td>
          <td>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(`${item.awardedOn}T12:00:00`))}</td>
          <td>{item.source === "automatic" ? ruleLabels[item.definition.rule] : "Manual auditada"}</td>
          <td><SchoolStatus tone={item.revoked ? "neutral" : "positive"}>{item.revoked ? "Revogada" : "Válida"}</SchoolStatus></td>
          <td>{item.source === "manual" ? <Button onClick={() => { setNotice(""); setCorrection(item); }}>Corrigir registro</Button> : <span>Gerida pela regra oficial</span>}</td>
        </tr>)}</SchoolTable> : awards.data?.length === 0 ? <p className="school-empty-state">Nenhuma conquista registrada para este aluno.</p> : null}
      </section>}
      {correction && <Modal title="Corrigir registro" busy={busy} close={closeOverlay}>
        <Button className="icon-button form-close" aria-label="Fechar" disabled={busy} onClick={closeOverlay}><X size={18} /></Button>
        <p>{correction.definition.name}</p>
        <form className="school-form-grid achievement-correction" onSubmit={event => void correct(correction, event)}>
          <label>Data<Input name="awardedOn" type="date" required defaultValue={correction.awardedOn} /></label>
          <label>Mensagem compartilhada<Textarea name="message" maxLength={2000} rows={2} defaultValue={correction.message} /></label>
          <label>Justificativa interna<Textarea name="privateJustification" required minLength={5} maxLength={2000} rows={2} defaultValue={correction.privateJustification} /></label>
          <label className="school-check-label"><input name="revoked" type="checkbox" defaultChecked={correction.revoked} /> Revogado</label>
          {notice && <p role="alert">{notice}</p>}
          <Button className="primary" type="submit" disabled={busy}>Salvar correção</Button>
        </form>
      </Modal>}
    </SchoolTabPanel>
  </main>;
}
