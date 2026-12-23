import { Modal } from "../../components/modal";
import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Feedback, Input, Loading, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { formatBrl, SchoolBack, SchoolStatus, SchoolTable, SchoolTabPanel, SchoolTabs } from "./school-ui";

type EventState = "draft" | "published" | "canceled" | "completed";
type Event = { websiteVisible: boolean; participationNotes: string; photoIds: string[]; videoIds: string[]; id: string; name: string; description: string; eventType: string; startsAt: string; endsAt: string; location: string; capacity: number | null; registrationOpensAt: string; registrationClosesAt: string; paid: boolean; priceCents: number; disciplineId: string | null; graduationLevelId: string | null; audience: "all" | "adult" | "child"; classId: string | null; state: EventState; revision: number; confirmedCount: number };
type Registration = { id: string; eventId: string; studentId: string; studentName: string; requestKind: "student" | "guardian" | "admin"; status: "pending" | "confirmed" | "rejected" | "canceled"; chargeId: string | null; attendanceStatus: "present" | "absent" | "unmarked" | null; participationConfirmedAt: string | null; revision: number };
type MediaOption = { id: string; name: string };
type EventOptions = { photos: MediaOption[]; videos: MediaOption[]; disciplines: Array<{ id: string; name: string }>; levels: Array<{ id: string; name: string; disciplineId: string }>; classes: Array<{ id: string; name: string; disciplineId: string }>; students: Array<{ id: string; name: string }> };

const blank = (): Event => ({ websiteVisible: false, participationNotes: "", photoIds: [], videoIds: [], id: "", name: "", description: "", eventType: "workshop", startsAt: "", endsAt: "", location: "", capacity: null, registrationOpensAt: "", registrationClosesAt: "", paid: false, priceCents: 0, disciplineId: null, graduationLevelId: null, audience: "all", classId: null, state: "draft", revision: 0, confirmedCount: 0 });
const eventStates: Record<EventState, string> = { draft: "Rascunho", published: "Publicado", canceled: "Cancelado", completed: "Concluído" };
const registrationStates = { pending: "Pendente", confirmed: "Confirmada", rejected: "Rejeitada", canceled: "Cancelada" };
const audienceLabels = { all: "Todos", adult: "Adultos", child: "Crianças" };
const statusTone = (state: EventState) => state === "published" || state === "completed" ? "positive" : state === "draft" ? "warning" : "neutral";
const registrationTone = (state: Registration["status"]) => state === "confirmed" ? "positive" : state === "pending" ? "warning" : "neutral";
const dateTime = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
function localInput(value: string) {
  if (!value || value.length === 16) return value;
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
}

function EventMedia({ label, options, ids, max, onChange }: {
  label: string; options: MediaOption[]; ids: string[]; max: number; onChange: (ids: string[]) => void;
}) {
  return <div>
    <label>{label}
      <Select value="" disabled={ids.length >= max} onChange={e => onChange([...ids, e.target.value])}>
        <option value="" disabled>{options.length ? "Adicionar à seleção" : "Nenhuma mídia publicada"}</option>
        {options.filter(item => !ids.includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
    </label>
    {ids.map((id, index) => <div className="school-action-row" key={id}>
      <span>{max === 24 && index === 0 && "Capa · "}{options.find(item => item.id === id)?.name ?? "Mídia indisponível"}</span>
      <Button type="button" onClick={() => onChange(ids.filter(value => value !== id))}>Remover</Button>
    </div>)}
  </div>;
}
const decimalFromCents = (cents: number) => `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
function centsFromDecimal(value: string) {
  const match = /^(\d{1,7})(?:[.,](\d{0,2}))?$/.exec(value);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : 0;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await adminRequest(url, init);
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data && typeof data === "object" && "erro" in data ? String(data.erro) : "Falha na solicitação.");
  return data as T;
}

export function SchoolEventsPage({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}/events`;
  const client = useQueryClient();
  const [activeTab, setActiveTab] = useState("events");
  const location = useLocation();
  useEffect(() => {
    if (new URLSearchParams(location.search).get("aba") === "registrations") setActiveTab("registrations");
  }, [location]);
  const [draft, setDraft] = useState(blank);
  const [editorOpen, setEditorOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  const [period,changePeriod]=useState("all"),[day,setDay]=useState("");
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const events = useQuery({ queryKey: ["school-events", org.id], queryFn: () => request<Event[]>(root) });
  const options = useQuery({ queryKey: ["school-event-options", org.id], queryFn: () => request<EventOptions>(root + "/options") });
  const regs = useQuery({ queryKey: ["school-event-regs", org.id, selected], enabled: !!selected, queryFn: () => request<Registration[]>(`${root}/${selected}/registrations`) });
  const filteredEvents = (events.data ?? []).filter(item => {
    const when=(value:string)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(value));
    if(day&&(when(item.startsAt)>day||when(item.endsAt)<day))return false;
    if(period!=="all"&&((Date.parse(item.endsAt)<Date.now())!==(period==="past")))return false;
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return (stateFilter === "all" || item.state === stateFilter) && (!query || `${item.name} ${item.description} ${item.eventType} ${item.location}`.toLocaleLowerCase("pt-BR").includes(query));
  });
  const selectedEvent = events.data?.find(item => item.id === selected);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    const notifyChanges=new FormData(event.currentTarget).has("notifyChanges");
    const { id, confirmedCount: _confirmedCount, ...input } = draft;
    try {
      await request(root + (id ? `/${id}` : ""), { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify({ ...input, notifyChanges, startsAt: new Date(draft.startsAt).toISOString(), endsAt: new Date(draft.endsAt).toISOString(),
          registrationOpensAt: new Date(draft.registrationOpensAt).toISOString(), registrationClosesAt: new Date(draft.registrationClosesAt).toISOString() }) });
      setDraft(blank()); setEditorOpen(false); setNotice("Evento salvo."); await client.invalidateQueries({ queryKey: ["school-events", org.id] });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao salvar o evento."); }
    finally { setBusy(false); }
  }
  async function decide(item: Registration, action: "confirm" | "reject" | "cancel") {
    if(action==="cancel"&&!confirm("Cancelar a inscrição gratuita de "+item.studentName+"? O registro continuará no histórico."))return;
    setBusy(true); setNotice("");
    try {
      await request(`${root}/registrations/${item.id}/decision`, { method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ action, revision: item.revision }) });
      await client.invalidateQueries({ queryKey: ["school-event-regs", org.id, selected] }); await client.invalidateQueries({ queryKey: ["school-events", org.id] });
      setNotice(action==="cancel"?"Inscrição cancelada.":action === "confirm" ? "Inscrição confirmada." : "Inscrição rejeitada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao decidir a inscrição."); }
    finally { setBusy(false); }
  }
  async function markAttendance(item: Registration, status: "present" | "absent") {
    setBusy(true); setNotice("");
    try {
      await request(`${root}/registrations/${item.id}/attendance`, { method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ revision: item.revision, status, confirmParticipation: status === "present" }) });
      await client.invalidateQueries({ queryKey: ["school-event-regs", org.id, selected] }); setNotice(status === "present" ? "Participação oficial confirmada." : "Ausência registrada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao registrar presença."); }
    finally { setBusy(false); }
  }
  function startEdit(item: Event) { setDraft(item); setEditorOpen(true); setNotice(""); setActiveTab("events"); }

  if (events.isPending || options.isPending) return <Loading>Carregando eventos…</Loading>;
  if (events.isError || options.isError) return <Feedback title="Eventos indisponíveis" error>Não foi possível carregar eventos, modalidades, turmas e alunos.</Feedback>;
  const tabs = [{ id: "events", label: "Eventos", count: events.data.length }, { id: "registrations", label: "Inscrições", count: selected ? regs.data?.length : undefined }];
  const disciplineLevels = options.data.levels.filter(item => item.disciplineId === draft.disciplineId);
  const eventClasses = options.data.classes.filter(item => !draft.disciplineId || item.disciplineId === draft.disciplineId);

  return <main className="school-page">
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    <PageHeading title="Eventos escolares" description="Agenda, público, inscrições e participação oficial." actions={<Button className="primary" onClick={() => { setDraft(blank()); setEditorOpen(true); setActiveTab("events"); setNotice(""); }}>Novo evento</Button>} />
    <SchoolTabs label="Gestão de eventos" items={tabs} active={activeTab} onChange={setActiveTab} idPrefix="school-events" />
    {notice && <p role="status" aria-live="polite">{notice}</p>}

    <SchoolTabPanel id="school-events-panel-events" tabId="school-events-tab-events" active={activeTab === "events"}>
      {editorOpen && <Modal drawer title={draft.id ? "Editar evento" : "Novo evento"} busy={busy} close={() => setEditorOpen(false)}>
        {notice && <p role="alert">{notice}</p>}
        {draft.id && <SchoolStatus tone={statusTone(draft.state)}>{eventStates[draft.state]}</SchoolStatus>}
        <form onSubmit={event => void save(event)}>
          <fieldset className="school-form-section"><legend>Identificação</legend>
            <div className="school-form-grid">
              <label>Nome<Input required maxLength={160} value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
              <label>Tipo de evento<Input required maxLength={80} value={draft.eventType} onChange={event => setDraft(current => ({ ...current, eventType: event.target.value }))} /></label>
              <label className="school-form-wide">Descrição<Textarea maxLength={5000} rows={4} value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} /></label>
            </div>
          </fieldset>
          <fieldset className="school-form-section"><legend>Agenda e inscrições</legend>
            <div className="school-form-grid">
              <label>Início<Input required type="datetime-local" value={localInput(draft.startsAt)} onChange={event => setDraft(current => ({ ...current, startsAt: event.target.value }))} /></label>
              <label>Fim<Input required type="datetime-local" value={localInput(draft.endsAt)} onChange={event => setDraft(current => ({ ...current, endsAt: event.target.value }))} /></label>
              <label>Local<Input maxLength={300} value={draft.location} onChange={event => setDraft(current => ({ ...current, location: event.target.value }))} /></label>
              <label>Capacidade opcional<Input type="number" min="1" max="100000" value={draft.capacity ?? ""} onChange={event => setDraft(current => ({ ...current, capacity: event.target.value ? Number(event.target.value) : null }))} /></label>
              <label>Abertura das inscrições<Input required type="datetime-local" value={localInput(draft.registrationOpensAt)} onChange={event => setDraft(current => ({ ...current, registrationOpensAt: event.target.value }))} /></label>
              <label>Encerramento das inscrições<Input required type="datetime-local" value={localInput(draft.registrationClosesAt)} onChange={event => setDraft(current => ({ ...current, registrationClosesAt: event.target.value }))} /></label>
            </div>
          </fieldset>
          <fieldset className="school-form-section"><legend>Público e estado</legend>
            <div className="school-form-grid">
              <label>Modalidade<Select value={draft.disciplineId ?? ""} onChange={event => setDraft(current => ({ ...current, disciplineId: event.target.value || null, graduationLevelId: null, classId: null }))}><option value="">Ambas as modalidades</option>{options.data.disciplines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <label>Graduação<Select value={draft.graduationLevelId ?? ""} onChange={event => setDraft(current => ({ ...current, graduationLevelId: event.target.value || null }))}><option value="">Qualquer graduação</option>{disciplineLevels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <label>Turma<Select value={draft.classId ?? ""} onChange={event => setDraft(current => ({ ...current, classId: event.target.value || null }))}><option value="">Qualquer turma</option>{eventClasses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <label>Faixa etária<Select value={draft.audience} onChange={event => setDraft(current => ({ ...current, audience: event.target.value as Event["audience"] }))}><option value="all">Todos</option><option value="adult">Adultos</option><option value="child">Crianças</option></Select></label>
              <label>Estado<Select value={draft.state} onChange={event => setDraft(current => ({ ...current, state: event.target.value as EventState }))}><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="canceled">Cancelado</option><option value="completed">Concluído</option></Select></label>
            </div>
          </fieldset>
          <fieldset className="school-form-section"><legend>Divulgação no site</legend>
            <label className="school-check-label"><input type="checkbox" role="switch" checked={draft.websiteVisible}
              onChange={e => setDraft({...draft, websiteVisible:e.target.checked})}/>Exibir no site público</label>
            <p className="school-inline-note">Somente eventos publicados ou concluídos aparecem no site. Uma turma específica limita a divulgação à modalidade dela. Inscrições continuam sujeitas às regras do portal.</p>
            {(draft.websiteVisible || draft.photoIds.length > 0 || draft.videoIds.length > 0) && <>
              <label>Orientações de participação<Textarea maxLength={3000} value={draft.participationNotes}
                onChange={e => setDraft({...draft, participationNotes:e.target.value})}/></label>
              <div className="school-form-grid">
                <EventMedia label="Fotos públicas (a primeira será a capa)" options={options.data.photos}
                  ids={draft.photoIds} max={24} onChange={photoIds => setDraft({...draft, photoIds})}/>
                <EventMedia label="Vídeos públicos" options={options.data.videos}
                  ids={draft.videoIds} max={12} onChange={videoIds => setDraft({...draft, videoIds})}/>
              </div>
            </>}
          </fieldset>
          <fieldset className="school-form-section"><legend>Inscrição e valor</legend>
            <div className="school-form-grid">
              <label className="school-check-label"><input type="checkbox" checked={draft.paid} onChange={event => setDraft(current => ({ ...current, paid: event.target.checked, priceCents: event.target.checked ? current.priceCents : 0 }))} /> Evento pago</label>
              {draft.paid && <label>Preço (R$)<Input required type="number" min="0.01" max="1000000" step="0.01" value={decimalFromCents(draft.priceCents)} onChange={event => setDraft(current => ({ ...current, priceCents: centsFromDecimal(event.target.value) }))} /></label>}
              <p className="school-inline-note">A inscrição paga usa o fluxo financeiro manual existente. Esta tela não registra pagamentos nem emite estornos.</p>
            </div>
          </fieldset>
          {draft.id&&draft.state==="published"&&<label><input type="checkbox" role="switch" name="notifyChanges"/>Avisar no Portal quem solicitou inscrição pendente ou confirmada sobre esta alteração</label>}
          <div className="school-action-row"><Button className="primary" disabled={busy}>Salvar evento</Button><Button type="button" onClick={() => { setDraft(blank()); setEditorOpen(false); }}>Cancelar</Button></div>
        </form>
      </Modal>}

      <section className="school-panel">
        <div className="school-section-heading"><div><h2>Eventos cadastrados</h2><p>Participantes confirmados e vagas configuradas.</p></div></div>
        <div className="school-filter-bar" aria-label="Filtros de eventos">
          <label>Período<Select value={period} onChange={e=>changePeriod(e.target.value)}><option value="all">Todos</option><option value="next">Próximos e em andamento</option><option value="past">Histórico</option></Select></label>
          <label>Calendário<Input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
          <label>Buscar evento<Input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome, tipo ou local" /></label>
          <label>Estado<Select value={stateFilter} onChange={event => setStateFilter(event.target.value)}><option value="all">Todos</option><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="canceled">Cancelado</option><option value="completed">Concluído</option></Select></label>
        </div>
        {filteredEvents.length ? <SchoolTable label="Eventos escolares cadastrados" columns={["Evento", "Data e local", "Inscrições", "Valor", "Estado", "Ações"]}>{filteredEvents.map(item => <tr key={item.id}>
          <td><strong>{item.name}</strong><small>{item.eventType} · {audienceLabels[item.audience]}{item.description ? ` · ${item.description}` : ""}</small></td>
          <td>{dateTime(item.startsAt)}<small>{item.location || "Local não informado"}</small></td>
          <td>{item.confirmedCount}{item.capacity ? ` / ${item.capacity}` : " confirmadas"}<small>{item.capacity ? `${Math.max(0, item.capacity - item.confirmedCount)} vagas restantes` : "Capacidade não limitada"}</small></td>
          <td>{item.paid ? formatBrl(item.priceCents) : "Gratuito"}</td>
          <td><SchoolStatus tone={statusTone(item.state)}>{eventStates[item.state]}</SchoolStatus>{item.websiteVisible && ["published","completed"].includes(item.state) && <small>Site público</small>}</td>
          <td><div className="school-table-actions"><Button onClick={() => startEdit(item)}>Editar</Button><Button onClick={() => { setSelected(item.id); setActiveTab("registrations"); setNotice(""); }}>Inscrições</Button></div></td>
        </tr>)}</SchoolTable> : <p className="school-empty-state">{search || stateFilter !== "all" ? "Nenhum evento corresponde a estes filtros." : "Nenhum evento cadastrado."}</p>}
      </section>
    </SchoolTabPanel>

    <SchoolTabPanel id="school-events-panel-registrations" tabId="school-events-tab-registrations" active={activeTab === "registrations"}>
      <section className="school-panel">
        <div className="school-section-heading"><div><h2>Inscrições e participação</h2><p>Confirmação e presença usam os estados oficiais registrados para o evento.</p></div></div>
        <label>Evento<Select value={selected} onChange={event => setSelected(event.target.value)}><option value="">Selecione um evento</option>{events.data.map(item => <option key={item.id} value={item.id}>{item.name} · {eventStates[item.state]}</option>)}</Select></label>
        {selectedEvent && <p className="school-inline-note">{selectedEvent.confirmedCount}{selectedEvent.capacity ? ` de ${selectedEvent.capacity}` : ""} inscrições confirmadas · {dateTime(selectedEvent.startsAt)}{selectedEvent.paid ? ` · ${formatBrl(selectedEvent.priceCents)}` : " · Gratuito"}</p>}
        {selected && regs.isPending && <Loading>Carregando inscrições…</Loading>}
        {selected && regs.isError && <p role="alert">Não foi possível carregar as inscrições deste evento.</p>}
        {regs.data?.length ? <SchoolTable label="Inscrições do evento" columns={["Aluno", "Solicitação", "Inscrição", "Participação", "Ações"]}>{regs.data.map(item => <tr key={item.id}>
          <td><strong>{item.studentName}</strong>{item.chargeId && <small>Cobrança vinculada ao fluxo financeiro do evento</small>}</td>
          <td>{item.requestKind === "guardian" ? "Responsável" : item.requestKind === "student" ? "Aluno" : "Administração"}</td>
          <td><SchoolStatus tone={registrationTone(item.status)}>{registrationStates[item.status]}</SchoolStatus></td>
          <td>{item.attendanceStatus === "present" ? <SchoolStatus tone="positive">Presente · participação confirmada</SchoolStatus> : item.attendanceStatus === "absent" ? <SchoolStatus tone="warning">Ausente</SchoolStatus> : <SchoolStatus tone="neutral">Sem registro</SchoolStatus>}</td>
          <td><div className="school-table-actions">
            {item.status === "pending" && <><Button className="primary" disabled={busy} onClick={() => void decide(item, "confirm")}>Confirmar</Button><Button disabled={busy} onClick={() => void decide(item, "reject")}>Rejeitar</Button></>}
            {item.status==="confirmed"&&item.attendanceStatus==="unmarked"&&!item.chargeId&&selectedEvent?.state==="published"&&!selectedEvent.paid&&Date.parse(selectedEvent.startsAt)>Date.now()&&<Button disabled={busy} onClick={()=>void decide(item,"cancel")}>Cancelar inscrição</Button>}
            {item.status === "confirmed" && item.attendanceStatus !== "present" && <Button className="primary" disabled={busy} onClick={() => void markAttendance(item, "present")}>Confirmar participação</Button>}
            {item.status === "confirmed" && item.attendanceStatus !== "absent" && <Button disabled={busy} onClick={() => void markAttendance(item, "absent")}>Registrar ausência</Button>}
          </div></td>
        </tr>)}</SchoolTable> : selected && regs.data?.length === 0 ? <p className="school-empty-state">Este evento não tem inscrições registradas.</p> : !selected ? <p className="school-empty-state">Selecione um evento para consultar suas inscrições.</p> : null}
      </section>
    </SchoolTabPanel>
  </main>;
}
