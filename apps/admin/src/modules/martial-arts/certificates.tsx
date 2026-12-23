import { Modal } from "../../components/modal";
import { useStudentSearch } from "./student-search";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Feedback, Input, Loading, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolStatus, SchoolTable, SchoolTabPanel, SchoolTabs } from "./school-ui";

type CertificateType = "participation" | "completion";
type Template = { id: string; title: string; certificateType: CertificateType; bodyText: string; workloadHours: string | number; instructorName: string; instructorTitle: string; active: boolean; revision: number };
type EventOption = { id: string; name: string; eventType: string; startsAt: string; endsAt: string; state: string; eligibleCount: number };
type EligibleStudent = { id: string; name: string; registrationId: string };
type Certificate = { id: string; studentId: string; studentName: string; eventId: string; templateId: string; certificateType: CertificateType; status: "active" | "revoked"; revision: number; replacesCertificateId: string | null; issuedAt: string; revokedAt: string | null; revocationReason: string | null; certificateTitle: string; eventName: string; workloadHours: string; eventDate: string };
type Issued = { id: string; studentId: string; studentName: string; status: string; certificateTitle: string; certificateType: CertificateType; eventName: string; verificationUrl: string };

const blankTemplate = (): Omit<Template, "id"> => ({ title: "", certificateType: "participation", bodyText: "Certificamos que participou da atividade descrita, cumprindo a carga horária indicada.", workloadHours: 1, instructorName: "", instructorTitle: "Professor responsável", active: true, revision: 0 });
const typeLabels: Record<CertificateType, string> = { participation: "Participação", completion: "Conclusão" };
const dateTime = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await adminRequest(url, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body && typeof body === "object" && "erro" in body && typeof body.erro === "string" ? body.erro : "Não foi possível concluir a solicitação.");
  return body as T;
}

export function SchoolCertificatesPage({ org, user, canManage }: { org: Organization; user: Identity; canManage: boolean }) {
  const root = `/admin/martial-arts/${org.id}/certificates`;
  const client = useQueryClient();
  const [activeTab, setActiveTab] = useState("issue");
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [draft, setDraft] = useState(blankTemplate);
  const [editing, setEditing] = useState("");
  const [eventId, setEventId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const studentSearch = useStudentSearch();
  const [eligible, setEligible] = useState<EligibleStudent[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [replacementId, setReplacementId] = useState("");
  const [replacementStudentId, setReplacementStudentId] = useState("");
  const [revokeId, setRevokeId] = useState("");
  const [reason, setReason] = useState("");
  const [issued, setIssued] = useState<Issued[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState("all");
  const templates = useQuery({ queryKey: ["school-certificate-templates", org.id], queryFn: () => jsonRequest<Template[]>(`${root}/templates`) });
  const events = useQuery({ queryKey: ["school-certificate-events", org.id], queryFn: () => jsonRequest<EventOption[]>(`${root}/events`) });
  const certificates = useQuery({ queryKey: ["school-certificates", org.id], queryFn: () => jsonRequest<Certificate[]>(root) });
  const selectedTemplate = templates.data?.find(item => item.id === templateId);
  const history = (certificates.data ?? []).filter(item => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return (historyFilter === "all" || item.status === historyFilter) && (!query || `${item.studentName} ${item.eventName} ${item.certificateTitle}`.toLocaleLowerCase("pt-BR").includes(query));
  });

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["school-certificate-templates", org.id] }),
      client.invalidateQueries({ queryKey: ["school-certificate-events", org.id] }),
      client.invalidateQueries({ queryKey: ["school-certificates", org.id] }),
    ]);
  }
  async function loadEligible(nextEvent: string, nextTemplate: string) {
    setEventId(nextEvent); setTemplateId(nextTemplate); setSelectedStudents([]); setEligible([]); setNotice("");
    const template = templates.data?.find(item => item.id === nextTemplate);
    if (!nextEvent || !template) return;
    setBusy(true);
    try { setEligible(await jsonRequest<EligibleStudent[]>(`${root}/events/${nextEvent}/eligible?type=${template.certificateType}`)); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao carregar participantes elegíveis."); }
    finally { setBusy(false); }
  }
  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      await jsonRequest(`${root}/templates${editing ? `/${editing}` : ""}`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(draft) });
      setDraft(blankTemplate()); setEditing(""); setTemplateEditorOpen(false); setNotice("Modelo salvo."); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao salvar o modelo."); }
    finally { setBusy(false); }
  }
  async function issueCertificates() {
    if (!eventId || !templateId || !selectedStudents.length) return;
    if (replacementId && selectedStudents.length !== 1) { setNotice("Uma substituição deve ser emitida para um aluno por vez."); return; }
    setBusy(true); setNotice("");
    try {
      const result = await jsonRequest<Issued[]>(`${root}/issue`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ eventId, templateId, items: selectedStudents.map(studentId => ({ studentId, replacesCertificateId: replacementId || null })) }) });
      setIssued(result); setSelectedStudents([]); setReplacementId(""); setReplacementStudentId(""); setNotice(`${result.length} certificado(s) emitido(s).`); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao emitir certificados."); }
    finally { setBusy(false); }
  }
  async function revoke(item: Certificate) {
    setBusy(true); setNotice("");
    try {
      await jsonRequest(`${root}/${item.id}/revoke`, { method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ revision: item.revision, reason }) });
      setRevokeId(""); setReason(""); setNotice("Certificado revogado com registro de auditoria."); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao revogar o certificado."); }
    finally { setBusy(false); }
  }
  async function download(id: string) {
    try {
      const response = await adminRequest(`${root}/${id}/pdf`);
      if (!response.ok) { const body = await response.json().catch(() => null); throw new Error(body?.message ?? body?.erro ?? "PDF indisponível."); }
      const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href = url; link.download = `certificado-${id}.pdf`; link.click(); URL.revokeObjectURL(url);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao baixar o PDF."); }
  }
  function editTemplate(item: Template) {
    setEditing(item.id); setDraft({ title: item.title, certificateType: item.certificateType, bodyText: item.bodyText, workloadHours: Number(item.workloadHours), instructorName: item.instructorName, instructorTitle: item.instructorTitle, active: item.active, revision: item.revision });
    setNotice(""); setTemplateEditorOpen(true); setActiveTab("templates");
  }
  function startReplacement(item: Certificate) {
    setReplacementId(item.id); setReplacementStudentId(item.studentId); setActiveTab("issue");
    void loadEligible(item.eventId, item.templateId).then(() => setSelectedStudents([item.studentId]));
  }

  if (templates.isPending || events.isPending || certificates.isPending) return <Loading>Carregando certificados…</Loading>;
  if (templates.isError || events.isError || certificates.isError) return <Feedback title="Certificados indisponíveis" error>Não foi possível carregar modelos, eventos e histórico.</Feedback>;
  const tabs = [{ id: "issue", label: "Emissão" }, { id: "templates", label: "Modelos", count: templates.data.length }, { id: "history", label: "Histórico", count: certificates.data.length }];

  return <main className="school-page">
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    <PageHeading title="Certificados" description="Emita somente a partir de participações oficiais confirmadas. PDFs são privados; a consulta pública de autenticidade não exibe o nome do aluno." />
    <SchoolTabs label="Gestão de certificados" items={tabs} active={activeTab} onChange={setActiveTab} idPrefix="school-certificates" />
    {notice && <p role="status" aria-live="polite">{notice}</p>}

    <SchoolTabPanel id="school-certificates-panel-issue" tabId="school-certificates-tab-issue" active={activeTab === "issue"}>
      {!canManage ? <p className="school-empty-state">Seu perfil pode consultar certificados, mas não tem permissão para emitir ou corrigir registros.</p> : <section className="school-panel">
        <h2>Elegibilidade e emissão</h2>
        <p>Participação exige presença oficial. Conclusão também exige evento concluído.</p>
        <div className="school-form-grid">
          <label>Evento encerrado<Select value={eventId} onChange={event => void loadEligible(event.target.value, templateId)}><option value="">Selecione um evento</option>{events.data.map(item => <option key={item.id} value={item.id}>{item.name} · {item.eligibleCount} participação(ões)</option>)}</Select></label>
          <label>Modelo ativo<Select value={templateId} onChange={event => void loadEligible(eventId, event.target.value)}><option value="">Selecione um modelo</option>{templates.data.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.title} · {typeLabels[item.certificateType]}</option>)}</Select></label>
        </div>
        {replacementId && <p className="school-inline-note">Substituição individual selecionada. O certificado anterior será revogado e vinculado ao novo.</p>}
        {busy && eventId && templateId && eligible.length === 0 && <Loading>Consultando participação oficial…</Loading>}
        {eligible.length > 0 ? <>
          <p className="school-inline-note">{eligible.length} participante(s) são elegíveis para este modelo e evento.</p>
          {studentSearch.field()}
          <div className="school-action-row"><Button type="button" onClick={() => setSelectedStudents(eligible.map(item => item.id))}>Selecionar todos ({eligible.length})</Button><Button type="button" onClick={() => setSelectedStudents([])}>Limpar seleção</Button></div>
          <SchoolTable label="Participantes elegíveis para certificado" columns={["Selecionar", "Aluno", "Participação"]}>{eligible.filter(item => studentSearch.matches(item.name)).map(item => <tr key={item.id}>
            <td><input aria-label={`Selecionar ${item.name}`} type="checkbox" checked={selectedStudents.includes(item.id)} disabled={Boolean(replacementId) && item.id !== replacementStudentId}
              onChange={event => setSelectedStudents(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} /></td>
            <td>{item.name}</td><td><SchoolStatus tone="positive">Participação verificada</SchoolStatus></td>
          </tr>)}</SchoolTable>
          <div className="school-action-row"><Button className="primary" type="button" disabled={busy || !selectedStudents.length || (Boolean(replacementId) && selectedStudents.length !== 1)} onClick={() => void issueCertificates()}>{replacementId ? "Emitir substituição" : `Emitir ${selectedStudents.length || ""} certificado(s)`}</Button>
            {replacementId && <Button type="button" onClick={() => { setReplacementId(""); setReplacementStudentId(""); setSelectedStudents([]); }}>Cancelar substituição</Button>}</div>
        </> : eventId && templateId && !busy ? <p className="school-empty-state">Nenhum participante é elegível para o tipo deste certificado.</p> : null}
        {issued.length > 0 && <section className="school-panel">
          <h3>Certificados emitidos nesta sessão</h3>
          <ul>{issued.map(item => <li key={item.id}><strong>{item.studentName}</strong> · {item.certificateTitle} · <Button type="button" onClick={() => void download(item.id)}>Baixar PDF privado</Button> · <a href={item.verificationUrl} target="_blank" rel="noopener noreferrer">Verificar autenticidade</a></li>)}</ul>
        </section>}
      </section>}
    </SchoolTabPanel>

    <SchoolTabPanel id="school-certificates-panel-templates" tabId="school-certificates-tab-templates" active={activeTab === "templates"}>
      {canManage && <section className="school-panel">
        <div className="school-section-heading"><div><h2>{editing ? "Editar modelo" : "Modelos de certificado"}</h2><p>O nome do aluno e os dados do evento entram no PDF pelo fluxo de emissão existente.</p></div>
          <Button className="primary" onClick={() => { setDraft(blankTemplate()); setEditing(""); setNotice(""); setTemplateEditorOpen(true); }}>{templateEditorOpen ? "Fechar formulário" : "Novo modelo"}</Button></div>
        {templateEditorOpen && <Modal drawer title={editing ? "Editar modelo" : "Novo modelo"} busy={busy} close={() => { setEditing(""); setTemplateEditorOpen(false); }}>
          {notice && <p role="alert">{notice}</p>}
          <form onSubmit={event => void saveTemplate(event)}>
          <fieldset className="school-form-section"><legend>Conteúdo e responsável</legend>
            <div className="school-form-grid">
              <label>Título<Input required maxLength={160} value={draft.title} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} /></label>
              <label>Tipo<Select value={draft.certificateType} onChange={event => setDraft(current => ({ ...current, certificateType: event.target.value as CertificateType }))}><option value="participation">Participação</option><option value="completion">Conclusão</option></Select></label>
              <label className="school-form-wide">Texto do certificado<Textarea required minLength={1} maxLength={500} rows={4} value={draft.bodyText} onChange={event => setDraft(current => ({ ...current, bodyText: event.target.value }))} /><small>Até 500 caracteres; informações oficiais são inseridas pelo sistema.</small></label>
              <label>Carga horária (horas)<Input required type="number" min="0.01" max="1000" step="0.01" value={draft.workloadHours} onChange={event => setDraft(current => ({ ...current, workloadHours: Number(event.target.value) }))} /></label>
              <label>Nome do responsável<Input required maxLength={160} value={draft.instructorName} onChange={event => setDraft(current => ({ ...current, instructorName: event.target.value }))} /></label>
              <label>Título do responsável<Input required maxLength={160} value={draft.instructorTitle} onChange={event => setDraft(current => ({ ...current, instructorTitle: event.target.value }))} /></label>
              <label className="school-check-label"><input type="checkbox" checked={draft.active} onChange={event => setDraft(current => ({ ...current, active: event.target.checked }))} /> Disponível para novas emissões</label>
            </div>
          </fieldset>
          <div className="school-action-row"><Button className="primary" disabled={busy}>Salvar modelo</Button><Button type="button" onClick={() => { setDraft(blankTemplate()); setEditing(""); }}>Limpar</Button></div>
        </form></Modal>}
        {templates.data.length ? <SchoolTable label="Modelos de certificado" columns={["Modelo", "Tipo", "Carga horária", "Responsável", "Estado", "Ação"]}>{templates.data.map(item => <tr key={item.id}>
          <td><strong>{item.title}</strong><small>{item.bodyText}</small></td><td>{typeLabels[item.certificateType]}</td><td>{item.workloadHours} h</td><td>{item.instructorName}<small>{item.instructorTitle}</small></td>
          <td><SchoolStatus tone={item.active ? "positive" : "neutral"}>{item.active ? "Ativo" : "Arquivado"}</SchoolStatus></td><td><Button onClick={() => editTemplate(item)}>Editar</Button></td>
        </tr>)}</SchoolTable> : <p className="school-empty-state">Nenhum modelo cadastrado.</p>}
      </section>}
      {!canManage && <p className="school-empty-state">Seu perfil não pode gerenciar modelos de certificado.</p>}
    </SchoolTabPanel>

    <SchoolTabPanel id="school-certificates-panel-history" tabId="school-certificates-tab-history" active={activeTab === "history"}>
      <section className="school-panel">
        <div className="school-section-heading"><div><h2>Histórico de certificados</h2><p>Emissões, revogações e substituições vinculadas aos registros oficiais.</p></div></div>
        <div className="school-filter-bar" aria-label="Filtros de certificados">
          <label>Buscar por aluno, evento ou título<Input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <label>Situação<Select value={historyFilter} onChange={event => setHistoryFilter(event.target.value)}><option value="all">Todas</option><option value="active">Válidos</option><option value="revoked">Revogados</option></Select></label>
        </div>
        {history.length ? <SchoolTable label="Histórico de certificados emitidos" columns={["Aluno", "Evento", "Tipo", "Emitido em", "Carga horária", "Situação", "Ações"]}>{history.map(item => <tr key={item.id}>
          <td>{item.studentName}</td><td>{item.eventName}<small>{item.certificateTitle}</small></td><td>{typeLabels[item.certificateType]}</td><td>{dateTime(item.issuedAt)}</td><td>{item.workloadHours} h</td>
          <td><SchoolStatus tone={item.status === "active" ? "positive" : "neutral"}>{item.status === "active" ? "Válido" : `Revogado${item.revocationReason ? `: ${item.revocationReason}` : ""}`}</SchoolStatus></td>
          <td><div className="school-table-actions">
            {item.status === "active" && <Button onClick={() => void download(item.id)}>Baixar PDF privado</Button>}
            {canManage&&item.status==="active"&&org.permissions.includes("martial_arts.graduation.manage")&&<CertificateLink org={org.id} item={item} user={user}/>}
            {canManage && item.status === "active" && <Button disabled={busy} onClick={() => startReplacement(item)}>Substituir</Button>}
            {canManage && item.status === "active" && revokeId !== item.id && <Button disabled={busy} onClick={() => { setRevokeId(item.id); setReason(""); }}>Revogar</Button>}
            {canManage && revokeId === item.id && <form onSubmit={event => { event.preventDefault(); void revoke(item); }}>
              <label>Motivo da revogação<Input minLength={5} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} required /></label>
              <Button disabled={busy || reason.trim().length < 5}>Confirmar revogação</Button><Button type="button" onClick={() => setRevokeId("")}>Cancelar</Button>
            </form>}
          </div></td>
        </tr>)}</SchoolTable> : <p className="school-empty-state">{search || historyFilter !== "all" ? "Nenhum certificado corresponde aos filtros." : "Nenhum certificado emitido."}</p>}
      </section>
    </SchoolTabPanel>
  </main>;
}


function CertificateLink({org,item,user}:{org:string;item:Certificate;user:Identity}){
  const [open,toggle]=useState(false),[busy,wait]=useState(false),[message,say]=useState("");
  const url=`/admin/martial-arts/${org}/certificates/${item.id}/progression`;
  const q=useQuery({queryKey:["school",org,user.id,item.id,"certificate-link"],enabled:open,
    queryFn:()=>jsonRequest<{revision:number;progression:string|null;items:{id:string;discipline:string;level:string;day:string}[]}>(url)});
  const data=q.data;
  return <><Button onClick={()=>{say("");toggle(true)}}>Relacionar graduação</Button>
    {open&&<Modal drawer title="Certificado e graduação" busy={busy} close={()=>toggle(false)}>
      <p>{item.studentName} · {item.eventName}</p>
      <p>Relacione apenas registros confirmados pela escola. O PDF e a graduação permanecem inalterados.</p>
      {data?<form key={data.revision} className="stock-form" onSubmit={async e=>{
        e.preventDefault();const progression=new FormData(e.currentTarget).get("progression")||null;
        wait(true);
        try{
          await jsonRequest(url,{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify({progression,revision:data.revision})});
          await q.refetch();say("Vínculo atualizado.");
        }catch{say("Verifique as permissões e a versão do registro.");await q.refetch()}
        finally{wait(false)}
      }}>
        <label>Graduação oficial<Select name="progression" defaultValue={data.progression??""}>
          <option value="">Sem vínculo</option>{data.items.map(p=><option value={p.id} key={p.id}>{p.discipline} · {p.level} · {p.day.split("-").reverse().join("/")}</option>)}
        </Select></label>
        <Button type="submit" disabled={busy}>Salvar vínculo</Button>
      </form>:<p>{q.isError?"Consulta indisponível.":"Consultando histórico…"}</p>}
      <p role="status">{message}</p>
    </Modal>}
  </>;
}
