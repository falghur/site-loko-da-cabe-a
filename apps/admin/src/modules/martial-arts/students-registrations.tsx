import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearchParams } from "react-router-dom";
import { Modal } from "../../components/modal";
import QRCode from "qrcode";
import { z } from "zod";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolTable } from "./school-ui";
import { RegistrationAgreementReview, requestedAgreementSchema } from "./registration-agreement-review";

const campaign = z.object({
  id: z.string(), name: z.string(), expiresOn: z.string(), maximumSubmissions: z.number(), submissionCount: z.number(),
  revision: z.number(), createdAt: z.string(), closedAt: z.string().nullable(), revokedAt: z.string().nullable(),
  state: z.enum(["open", "closed", "revoked", "expired", "full"]),
});
const campaignList = z.object({ items: z.array(campaign) });
const requestRow = z.object({
  id: z.string(), campaignId: z.string(), campaignName: z.string(), fullName: z.string().nullable(), dateOfBirth: z.string().nullable(), phone: z.string().nullable(),
  email: z.string().nullable(), status: z.enum(["pending", "approved", "rejected"]), revision: z.number(), reviewedAt: z.string().nullable(),
  identityVerifiedAt: z.string().nullable(), studentId: z.string().nullable(), createdAt: z.string(), anonymizedAt: z.string().nullable(),
  modalities: z.array(z.object({ disciplineId: z.string(), slug: z.string(), name: z.string(), declaredGraduation: z.string().nullable() })),
  hasRequestedAgreement: z.boolean().optional(),
});
const requestList = z.object({ items: z.array(requestRow), hasNext: z.boolean(), page: z.number() });
const candidate = z.object({
  id: z.string(), fullName: z.string(), preferredName: z.string().nullable(), dateOfBirth: z.string(), phone: z.string().nullable(),
  email: z.string().nullable(), address: z.string().nullable(), externalStudentIdentifier: z.string().nullable(),
  enrollmentDate: z.string().nullable(), status: z.string(), revision: z.number(), reasons: z.array(z.string()),
});
const detailSchema = requestRow.extend({
  approximateStartDate: z.string().nullable(), guardianName: z.string().nullable(), guardianPhone: z.string().nullable(),
  guardianEmail: z.string().nullable(), candidates: z.array(candidate), requestedAgreement: requestedAgreementSchema.nullable(),
});
type RequestDetail = z.infer<typeof detailSchema>;
type Draft = {
  fullName: string; dateOfBirth: string; phone: string; email: string; approximateStartDate: string;
  guardianName: string; guardianPhone: string; guardianEmail: string; identityVerified: boolean;
  modalities: Array<{ slug: "krav-maga-bukan" | "shen-zhen-tao"; declaredGraduation: string }>;
};
type TransientLink = { campaignId: string; url: string };
const modalityNames = { "krav-maga-bukan": "Krav Maga Bukan", "shen-zhen-tao": "Shen Zhen Tao" } as const;
const reasonNames: Record<string, string> = {
  fullName: "nome", nameAndBirthDate: "nome e nascimento", phone: "telefone", email: "e-mail", externalStudentIdentifier: "identificador externo",
};
const statusNames = { pending: "Pendente", approved: "Aprovada", rejected: "Rejeitada" };
const campaignStatusNames = { open: "Aberta", closed: "Encerrada", revoked: "Revogada", expired: "Expirada", full: "Limite atingido" };
const day = (value: string) => value.slice(0, 10).split("-").reverse().join("/");
const rootPath = (org: string) => `/admin/martial-arts/${org}/students`;

export function StudentRegistrationsPage({ org, user }: { org: Organization; user: Identity }) {
  const canManage = org.permissions.includes("martial_arts.students.manage");
  const client = useQueryClient();
  const root = rootPath(org.id);
  const [campaignName, setCampaignName] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [maximumSubmissions, setMaximumSubmissions] = useState("");
  const [campaignMessage, setCampaignMessage] = useState("");
  const [activeLink, setActiveLink] = useState<TransientLink | null>(null);
  const [qrData, setQrData] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filters, navigate] = useSearchParams();
  const location = useLocation();
  const selectedCampaign = filters.get("campanha") ?? "";
  const requestsOnly = Boolean(selectedCampaign) || filters.has("pendentes");
  const [statusFilter, setStatusFilter] = useState(selectedCampaign ? "all" : "pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedRequest, setSelectedRequest] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState("");
  const [selectedForBatch, setSelectedForBatch] = useState<string[]>([]);
  const [retentionBefore, setRetentionBefore] = useState("");
  const campaigns = useQuery({
    queryKey: ["school", user.id, org.id, "student-registration-campaigns"],
    queryFn: async ({ signal }) => campaignList.parse(await (await adminRequest(`${root}/registrations/campaigns`, { signal })).json()),
  });
  const params = new URLSearchParams({ page: String(page) });
  if (statusFilter !== "all") params.set("status", statusFilter);
  if (selectedCampaign) params.set("campaignId", selectedCampaign);
  if (search) params.set("search", search);
  const requests = useQuery({
    queryKey: ["school", user.id, org.id, "student-registration-requests", page, statusFilter, selectedCampaign, search],
    queryFn: async ({ signal }) => requestList.parse(await (await adminRequest(`${root}/registrations/requests?${params}`, { signal })).json()),
  });
  const detail = useQuery({
    queryKey: ["school", user.id, org.id, "student-registration-request", selectedRequest], enabled: Boolean(selectedRequest),
    queryFn: async ({ signal }) => detailSchema.parse(await (await adminRequest(`${root}/registrations/requests/${selectedRequest}`, { signal })).json()),
  });

  useEffect(() => {
    if (!activeLink) { setQrData(""); return; }
    let live = true;
    QRCode.toDataURL(activeLink.url, { errorCorrectionLevel: "M", margin: 2, width: 320 })
      .then((value) => { if (live) setQrData(value); })
      .catch(() => { if (live) setCampaignMessage("Não foi possível gerar o QR Code."); });
    return () => { live = false; };
  }, [activeLink]);

  useEffect(() => {
    if (!detail.data) { setDraft(null); return; }
    setDraft(toDraft(detail.data));
  }, [detail.data]);

  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "student-registration-campaigns"] }),
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "student-registration-requests"] }),
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "student-registration-request", selectedRequest] }),
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "students"] }),
    ]);
  };
  const write = async (path: string, method: string, body?: unknown) => adminRequest(`${root}${path}`, {
    method, headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
    body: JSON.stringify(body ?? {}),
  });
  const createCampaign = async (event: React.FormEvent) => {
    event.preventDefault(); setCampaignMessage(""); setSaving(true);
    try {
      const response = await write("/registrations/campaigns", "POST", { name: campaignName, expiresOn, maximumSubmissions: Number(maximumSubmissions) });
      const result = z.object({ campaign: z.object({ id: z.string() }), registrationUrl: z.string().url() }).parse(await response.json());
      setCreating(false);
      setActiveLink({ campaignId: result.campaign.id, url: result.registrationUrl });
      setCampaignName(""); setExpiresOn(""); setMaximumSubmissions(""); setCampaignMessage("Campanha criada. O link é mostrado uma vez; guarde-o ou gere outro link posteriormente.");
      await refresh();
    } catch (error) { setCampaignMessage(messageOf(error, "Não foi possível criar a campanha.")); }
    finally { setSaving(false); }
  };
  const copyLink = async () => {
    if (!activeLink) return;
    try { await navigator.clipboard.writeText(activeLink.url); setCampaignMessage("Link copiado."); }
    catch { setCampaignMessage("O navegador bloqueou a cópia. Selecione e copie o link exibido."); }
  };
  const rotateLink = async (id: string) => {
    setCampaignMessage("");
    try {
      const response = await write(`/registrations/campaigns/${id}/link`, "POST");
      const result = z.object({ registrationUrl: z.string().url() }).parse(await response.json());
      setActiveLink({ campaignId: id, url: result.registrationUrl });
      setCampaignMessage("Novo link criado; o anterior foi invalidado."); await refresh();
      await navigator.clipboard.writeText(result.registrationUrl).catch(() => undefined);
    } catch (error) { setCampaignMessage(messageOf(error, "Não foi possível gerar outro link.")); }
  };
  const changeCampaign = async (id: string, action: "close" | "revoke") => {
    if (!window.confirm(action === "revoke" ? "Revogar este link agora?" : "Encerrar esta campanha agora?")) return;
    try { await write(`/registrations/campaigns/${id}/${action}`, "POST"); await refresh(); }
    catch (error) { setCampaignMessage(messageOf(error, "Não foi possível atualizar a campanha.")); }
  };
  const saveReview = async () => {
    if (!detail.data || !draft) return;
    setNotice("");
    try {
      await write(`/registrations/requests/${detail.data.id}`, "PUT", {
        revision: detail.data.revision, fullName: draft.fullName, dateOfBirth: draft.dateOfBirth,
        phone: draft.phone, email: draft.email || null, approximateStartDate: draft.approximateStartDate || null,
        guardianName: draft.guardianName || null, guardianPhone: draft.guardianPhone || null, guardianEmail: draft.guardianEmail || null,
        identityVerified: draft.identityVerified,
        modalities: draft.modalities.map((item) => ({ ...item, declaredGraduation: item.declaredGraduation || null })),
      });
      setNotice("Revisão salva. Confira os possíveis cadastros correspondentes antes de aprovar."); await refresh();
    } catch (error) { setNotice(messageOf(error, "Não foi possível salvar a revisão.")); }
  };
  const approve = async (studentId: string | null, agreement: unknown = null, confirmChangedTerms = false) => {
    if (!detail.data) return;
    setNotice("");
    try {
      const response = await write(`/registrations/requests/${detail.data.id}/approve`, "POST", { revision: detail.data.revision, existingStudentId: studentId, agreement, confirmChangedTerms });
      const result = z.object({ studentId: z.string(), created: z.boolean() }).parse(await response.json());
      setNotice(agreement ? "Inscrição e contrato aprovados." : result.created ? "Aprovação concluída. Aluno criado, sem matrícula, graduação, cobrança ou responsável associado." : "Solicitação vinculada ao aluno existente. O cadastro existente não foi alterado.");
      await refresh();
    } catch (error) { setNotice(messageOf(error, "Não foi possível aprovar.")); }
  };
  const reject = async () => {
    if (!detail.data) return;
    if (!window.confirm("Rejeitar esta solicitação? Nenhum aluno será criado.")) return;
    try { await write(`/registrations/requests/${detail.data.id}/reject`, "POST", { revision: detail.data.revision }); setNotice("Solicitação rejeitada."); await refresh(); }
    catch (error) { setNotice(messageOf(error, "Não foi possível rejeitar.")); }
  };
  const approveBatch = async () => {
    if (!requests.data || !selectedForBatch.length) return;
    const rows = requests.data.items.filter((item) => selectedForBatch.includes(item.id)).map(({ id, revision }) => ({ id, revision }));
    try {
      const response = await write("/registrations/requests/approve-batch", "POST", { requests: rows });
      const result = z.object({ approved: z.number(), results: z.array(z.object({ id: z.string(), issue: z.string().nullable() })) }).parse(await response.json());
      setNotice(`${result.approved} solicitação(ões) aprovada(s).${result.results.some((item) => item.issue) ? " Revise os itens com pendência na lista." : ""}`);
      setSelectedForBatch([]); await refresh();
    } catch (error) { setNotice(messageOf(error, "Não foi possível executar as aprovações.")); }
  };
  const anonymizeOldRequests = async () => {
    if (!retentionBefore || !window.confirm(`Anonimizar solicitações rejeitadas e de campanhas expiradas criadas antes de ${day(retentionBefore)}? Esta operação é irreversível. Solicitações aprovadas serão preservadas.`)) return;
    try {
      const response = await write("/registrations/retention/anonymize", "POST", { before: retentionBefore });
      const result = z.object({ anonymized: z.number() }).parse(await response.json());
      setNotice(`${result.anonymized} solicitação(ões) anonimizada(s). O histórico de auditoria foi mantido.${result.anonymized === 5000 ? " O limite deste lote foi atingido; repita para continuar." : ""}`);
      await refresh();
    } catch (error) { setNotice(messageOf(error, "Não foi possível aplicar a retenção.")); }
  };
  useEffect(() => {
    setPage(1);
    setStatusFilter(selectedCampaign ? "all" : "pending");
    setSearch("");
    setSelectedRequest("");
    setNotice("");
    window.scrollTo(0, 0);
  }, [selectedCampaign, location.key]);

  useEffect(() => { setSelectedForBatch([]); }, [page, search, selectedCampaign, statusFilter]);
  const currentCampaign = campaigns.data?.items.find(item => item.id === selectedCampaign);

  return <div className="stock-page">
    <SchoolBack to="/martial-arts/students">Voltar aos alunos</SchoolBack>
    <PageHeading title="Inscrições por campanha" description="Campanhas e solicitações de cadastro recebidas pela escola." />
    <p>Links públicos recebem solicitações. Aprovar cria ou vincula um aluno, sem matrícula, graduação, responsável ou cobrança automáticas.</p>

    {requestsOnly && <div><button className="button" onClick={() => navigate({})}>Voltar às campanhas</button></div>}
    {!requestsOnly && <section className="stock-section">
      <div className="school-section-heading">
        <h2>Campanhas</h2>
        {canManage && <button className="button primary" onClick={() => { setCampaignMessage(""); setCreating(true); }}>Nova campanha</button>}
      </div>
      {canManage && creating && <Modal drawer title="Nova campanha" busy={saving} close={() => { setCreating(false); setCampaignMessage(""); }}>
      <form className="stock-form" onSubmit={createCampaign}>
        <label>Nome da campanha *<input required maxLength={150} value={campaignName} onChange={(event) => setCampaignName(event.target.value)} placeholder="Ex.: Inscrições de dezembro"/></label>
        <label>Data de encerramento *<input required type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)}/></label>
        <label>Máximo de solicitações *<input required type="number" min={1} max={10000} step={1} value={maximumSubmissions} onChange={(event) => setMaximumSubmissions(event.target.value)} placeholder="1 a 10.000"/></label>
        <button className="button" disabled={saving || !campaignName.trim() || !expiresOn || !maximumSubmissions}>Criar campanha</button>
        {campaignMessage && <p role="alert">{campaignMessage}</p>}
      </form></Modal>}
      {!creating && campaignMessage && <p role="status">{campaignMessage}</p>}
      {activeLink && <div className="registration-link-card">
        <h3>Link da campanha</h3>
        <p><a href={activeLink.url} data-qr-destination={activeLink.url} target="_blank" rel="noopener noreferrer">{activeLink.url}</a></p>
        <div className="stock-actions"><button className="button" onClick={copyLink}>Copiar link</button>{qrData && <a className="button" href={qrData} download="inscricao-martial-arts.png">Baixar QR Code</a>}</div>
        {qrData && <img src={qrData} alt="QR Code do link da campanha" width={220} height={220} data-qr-destination={activeLink.url}/>} 
      </div>}
      {campaigns.isPending ? <Loading>Carregando campanhas…</Loading> : campaigns.isError ? <Feedback title="Campanhas indisponíveis" error/> : campaigns.data.items.length ? <SchoolTable label="Campanhas de inscrição" columns={["Campanha", "Expiração", "Solicitações", "Situação", "Ações"]}>
        {campaigns.data.items.map((item) => <tr key={item.id}>
          <td>{item.name}</td><td>{day(item.expiresOn)}</td><td>{item.submissionCount} / {item.maximumSubmissions}</td><td>{campaignStatusNames[item.state]}</td>
          <td><div className="stock-actions"><button className="button" onClick={() => navigate({ campanha: item.id })}>Ver solicitações</button>{canManage && item.state === "open" && <>
            <button className="button" onClick={() => void rotateLink(item.id)}>Gerar novo link e copiar</button>
            <button className="button" onClick={() => void changeCampaign(item.id, "close")}>Encerrar</button>
            <button className="button" onClick={() => void changeCampaign(item.id, "revoke")}>Revogar</button>
          </>}</div></td>
        </tr>)}
      </SchoolTable> : <p>Nenhuma campanha cadastrada.</p>}
    </section>}

    <section className="stock-section">
      <h2>Solicitações recebidas</h2>
      {currentCampaign && <p><strong>{currentCampaign.name}</strong> · {currentCampaign.submissionCount} recebida(s)</p>}
      {!selectedRequest && notice && <p role="status">{notice}</p>}
      <div className="stock-form school-management-filters">
        <label>Buscar pessoa<input type="search" maxLength={100} value={search} placeholder="Nome, telefone ou e-mail" onChange={(event) => { setSearch(event.target.value); setPage(1); }}/></label>
        <label>Campanha<select value={selectedCampaign} onChange={(event) => { navigate(event.target.value ? { campanha: event.target.value } : {}); }}><option value="">Todas</option>{campaigns.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Situação<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="pending">Pendentes</option><option value="approved">Aprovadas</option><option value="rejected">Rejeitadas</option><option value="all">Todas</option></select></label>
      </div>
      {requests.isPending ? <Loading>Carregando solicitações…</Loading> : requests.isError ? <Feedback title="Solicitações indisponíveis" error/> : requests.data.items.length ? <>
        {canManage && statusFilter !== "approved" && <div className="stock-actions"><button className="button" disabled={!selectedForBatch.length} onClick={() => void approveBatch()}>Aprovar selecionadas ({selectedForBatch.length})</button></div>}
        <SchoolTable label="Solicitações de inscrição" columns={[...(canManage && statusFilter !== "approved" ? ["Selecionar"] : []), "Pessoa", "Nascimento", "WhatsApp", "Modalidade(s)", "Campanha", "Situação", "Revisão"]}>
          {requests.data.items.map((item) => {
            const eligible = item.status === "pending" && item.reviewedAt && item.identityVerifiedAt && !item.hasRequestedAgreement;
            return <tr key={item.id}>
              {canManage && statusFilter !== "approved" && <td><input type="checkbox" aria-label={`Selecionar ${item.fullName} para aprovação em lote`} disabled={!eligible} checked={selectedForBatch.includes(item.id)} onChange={(event) => setSelectedForBatch((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))}/></td>}
              <td>{item.anonymizedAt ? "Dados anonimizados" : item.fullName ?? "—"}</td><td>{item.dateOfBirth ? day(item.dateOfBirth) : "—"}</td><td>{item.anonymizedAt ? "—" : item.phone ?? "—"}</td><td>{item.modalities.map((modality) => modality.name).join(", ") || "—"}</td><td>{item.campaignName}</td><td>{item.anonymizedAt ? "Anonimizada" : statusNames[item.status]}</td>
              <td><button className="button" onClick={() => { setSelectedRequest(item.id); setNotice(""); }}>{item.status === "pending" ? "Revisar" : "Ver registro"}</button></td>
            </tr>;
          })}
        </SchoolTable>
        <div className="stock-actions"><button className="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page}</span><button className="button" disabled={!requests.data.hasNext} onClick={() => setPage((value) => value + 1)}>Próxima</button></div>
      </> : <p>Nenhuma solicitação encontrada.</p>}
    </section>

      {canManage && <details className="registration-retention stock-form">
        <summary>Retenção de solicitações</summary>
        <p>Sem prazo automático definido. Escolha a data conforme a política aprovada pela escola. O processo anonimiza solicitações rejeitadas e pendentes de campanhas expiradas anteriores ao corte; as aprovadas e os eventos de auditoria são preservados.</p>
        <label>Anônimas criadas antes de<input type="date" required value={retentionBefore} onChange={(event) => setRetentionBefore(event.target.value)}/></label>
        <button className="button" disabled={!retentionBefore} onClick={() => void anonymizeOldRequests()}>Aplicar retenção manual</button>
      </details>}
    {selectedRequest && <Modal drawer title="Revisão da solicitação" close={() => { setSelectedRequest(""); setDraft(null); setNotice(""); }}>
      <div className="registration-review">
      {detail.isPending ? <Loading>Carregando solicitação…</Loading> : detail.isError || !detail.data ? <Feedback title="Solicitação indisponível" error/> : <>
        {draft && <>
          <p><strong>Campanha:</strong> {detail.data.campaignName} · <strong>Recebida:</strong> {day(detail.data.createdAt)}</p>
          <p><strong>Situação:</strong> {statusNames[detail.data.status]}{detail.data.studentId ? ` · Aluno vinculado: ${detail.data.studentId}` : ""}</p>
          {detail.data.anonymizedAt && <p>Dados pessoais removidos em {day(detail.data.anonymizedAt)}. O registro de decisão e sua auditoria foram preservados.</p>}
          {detail.data.status === "pending" && canManage ? <>
            <div className="stock-form registration-review-fields">
              <label>Nome completo *<input required maxLength={150} value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}/></label>
              <label>Nascimento *<input required type="date" value={draft.dateOfBirth.slice(0, 10)} onChange={(event) => setDraft({ ...draft, dateOfBirth: event.target.value })}/></label>
              <label>WhatsApp *<input required maxLength={32} value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })}/></label>
              <label>E-mail<input type="email" maxLength={254} value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })}/></label>
              <label>Início aproximado<input type="date" value={draft.approximateStartDate.slice(0, 10)} onChange={(event) => setDraft({ ...draft, approximateStartDate: event.target.value })}/></label>
              <label>Responsável legal<input maxLength={150} value={draft.guardianName} onChange={(event) => setDraft({ ...draft, guardianName: event.target.value })}/></label>
              <label>WhatsApp do responsável<input maxLength={32} value={draft.guardianPhone} onChange={(event) => setDraft({ ...draft, guardianPhone: event.target.value })}/></label>
              <label>E-mail do responsável<input type="email" maxLength={254} value={draft.guardianEmail} onChange={(event) => setDraft({ ...draft, guardianEmail: event.target.value })}/></label>
            </div>
            <fieldset className="registration-modality-review"><legend>Modalidades e graduações declaradas</legend>
              {Object.entries(modalityNames).map(([slug, name]) => {
                const current = draft.modalities.find((item) => item.slug === slug);
                return <div className="stock-form" key={slug}>
                  <label><input type="checkbox" checked={Boolean(current)} onChange={(event) => setDraft({ ...draft, modalities: event.target.checked ? [...draft.modalities, { slug: slug as Draft["modalities"][number]["slug"], declaredGraduation: "" }] : draft.modalities.filter((item) => item.slug !== slug) })}/>{name}</label>
                  {current && <label>Graduação declarada (confirme antes de atribuir)<input maxLength={150} value={current.declaredGraduation} onChange={(event) => setDraft({ ...draft, modalities: draft.modalities.map((item) => item.slug === slug ? { ...item, declaredGraduation: event.target.value } : item) })}/></label>}
                </div>;
              })}
            </fieldset>
            <label className="registration-identity-check"><input type="checkbox" checked={draft.identityVerified} onChange={(event) => setDraft({ ...draft, identityVerified: event.target.checked })}/>Confirmo que revisei os dados e verifiquei a identidade desta pessoa.</label>
            <div className="stock-actions"><button className="button" onClick={() => void saveReview()}>Salvar revisão</button><button className="button" onClick={() => void reject()}>Rejeitar solicitação</button></div>
            {detail.data.reviewedAt && detail.data.identityVerifiedAt && <>
              <h3>Possíveis cadastros existentes</h3>
              {detail.data.requestedAgreement ? <RegistrationAgreementReview key={detail.data.id} org={org} user={user} requested={detail.data.requestedAgreement} candidates={detail.data.candidates} onApprove={approve}/> : detail.data.candidates.length ? <ul className="registration-candidates">{detail.data.candidates.map((item) => <li key={item.id}>
                <div><strong>{item.fullName}</strong> · nascimento {day(item.dateOfBirth)} · {item.phone ?? "sem telefone"} · {item.email ?? "sem e-mail"}
                  <small> Correspondência por: {item.reasons.map((reason) => reasonNames[reason] ?? reason).join(", ")}</small></div>
                <button className="button" disabled={!draft.identityVerified || !detail.data.reviewedAt} onClick={() => void approve(item.id)}>Vincular e aprovar este cadastro</button>
              </li>)}</ul> : <p>Nenhuma correspondência encontrada. A aprovação criará apenas o cadastro básico do aluno.</p>}
              {!detail.data.requestedAgreement && !detail.data.candidates.length && <button className="button" disabled={!draft.identityVerified} onClick={() => void approve(null)}>Aprovar e criar aluno</button>}
            </>}
          </> : <>
            <p>WhatsApp: {detail.data.anonymizedAt ? "removido" : detail.data.phone ?? "não informado"} · E-mail: {detail.data.anonymizedAt ? "removido" : detail.data.email ?? "não informado"}</p>
            <p>Responsável: {detail.data.anonymizedAt ? "removido" : detail.data.guardianName ?? "não informado"} · WhatsApp: {detail.data.anonymizedAt ? "removido" : detail.data.guardianPhone ?? "não informado"}</p>
            <ul>{detail.data.modalities.map((item) => <li key={item.slug}>{item.name} · graduação declarada: {item.declaredGraduation ?? "não informada"}</li>)}</ul>
          </>}
          {notice && <p role="status">{notice}</p>}
        </>}
      </>}
      </div>
    </Modal>}
  </div>;
}

function toDraft(value: RequestDetail): Draft {
  return {
    fullName: value.fullName ?? "", dateOfBirth: value.dateOfBirth?.slice(0, 10) ?? "", phone: value.phone ?? "", email: value.email ?? "",
    approximateStartDate: value.approximateStartDate?.slice(0, 10) ?? "", guardianName: value.guardianName ?? "",
    guardianPhone: value.guardianPhone ?? "", guardianEmail: value.guardianEmail ?? "", identityVerified: Boolean(value.identityVerifiedAt),
    modalities: value.modalities.map((item) => ({ slug: item.slug as Draft["modalities"][number]["slug"], declaredGraduation: item.declaredGraduation ?? "" })),
  };
}
function messageOf(error: unknown, fallback: string) { return error instanceof Error ? error.message : fallback; }
