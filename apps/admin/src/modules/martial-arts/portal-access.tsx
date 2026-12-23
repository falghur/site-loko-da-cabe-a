import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useStudentSearch } from "./student-search";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolStatus, SchoolTabPanel, SchoolTabs, SchoolTable } from "./school-ui";
import { PortalContractRequests } from "./portal-contract-requests";

const studentSchema = z.object({ id: z.string(), fullName: z.string(), preferredName: z.string().nullable(), dateOfBirth: z.string(), email: z.string().nullable(), status: z.string() });
const dependentSchema = z.object({ studentId: z.string(), studentName: z.string(), authorizedContact: z.boolean(), responsiblePayer: z.boolean() });
const guardianSchema = z.object({ id: z.string(), name: z.string(), email: z.string().nullable(), phone: z.string().nullable(), dependents: z.array(dependentSchema) });
const recipientSchema = z.object({ students: z.array(studentSchema), guardians: z.array(guardianSchema) });
const accessSchema = z.object({ id: z.string(), kind: z.string(), studentId: z.string().nullable(), guardianId: z.string().nullable(), personalAccess: z.boolean(), academicAccess: z.boolean(), financialAccess: z.boolean(), contractAccess: z.boolean(), studentName: z.string().nullable(), guardianName: z.string().nullable(), revokedAt: z.string().nullable() });
const accountSchema = z.object({ userId: z.string(), name: z.string(), email: z.string().nullable(), username: z.string().nullable(), status: z.string(), createdAt: z.string(), roles: z.array(z.string()), access: z.array(accessSchema) });
const invitationSchema = z.object({ id: z.string(), purpose: z.string(), recipientName: z.string(), recipientEmail: z.string().nullable(), recipientUsername: z.string().nullable(), status: z.string(), createdAt: z.string(), expiresAt: z.string(), consumedAt: z.string().nullable(), revokedAt: z.string().nullable() });
const listSchema = z.object({ accounts: z.array(accountSchema), accountsHasMore: z.boolean(), invitations: z.array(invitationSchema) });
type Grant = { kind: "student" | "guardian" | "payer"; studentId: string | null; guardianId: string | null; personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; contractAccess: boolean; childAccountAuthorized: boolean; relationshipVerified: boolean };

function minor(dateOfBirth: string) {
  const birth = new Date(`${dateOfBirth}T12:00:00`); const today = new Date();
  let years = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) years--;
  return years < 18;
}

function statusLabel(status: string) {
  return ({ active: "Ativa", suspended: "Suspensa", pending: "Pendente", used: "Utilizado", revoked: "Revogado", expired: "Expirado" } as Record<string, string>)[status] ?? status;
}

async function post(path: string, csrf: string, body?: unknown) {
  const response = await adminRequest(path, { method: "POST", headers: { "X-CSRF-Token": csrf, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return response.status === 204 ? undefined : response.json() as Promise<unknown>;
}

export function PortalAccessPage({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}/portal-access`;
  const client = useQueryClient();
  const [kind, setKind] = useState<"student" | "guardian">("student");
  const [activeTab, setActiveTab] = useState("invites");
  const location = useLocation();
  useEffect(() => {
    if (new URLSearchParams(location.search).get("aba") === "requests") setActiveTab("requests");
  }, [location]);
  const studentSearch = useStudentSearch();
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [guardianId, setGuardianId] = useState("");
  const [guardianStudentIds, setGuardianStudentIds] = useState<string[]>([]);
  const [standaloneGuardian, setStandaloneGuardian] = useState(false);
  const [guardianRole, setGuardianRole] = useState<"guardian" | "payer" | "both">("guardian");
  const [personalAccess, setPersonalAccess] = useState(true);
  const [academicAccess, setAcademicAccess] = useState(true);
  const [financialAccess, setFinancialAccess] = useState(false);
  const [contractAccess, setContractAccess] = useState(false);
  const [childApproval, setChildApproval] = useState(false);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [recipientUsername, setRecipientUsername] = useState("");
  const [notice, setNotice] = useState("");
  const [links, setLinks] = useState<Array<{ id: string; label: string; url: string }>>([]);
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ["school", user.id, org.id, "portal-access"], queryFn: async ({ signal }) =>
    listSchema.parse(await (await adminRequest(root, { signal })).json()) });
  const recipients = useQuery({ queryKey: ["school", user.id, org.id, "portal-recipients"], queryFn: async ({ signal }) =>
    recipientSchema.parse(await (await adminRequest(`${root}/recipients`, { signal })).json()) });
  const guardian = useMemo(() => recipients.data?.guardians.find((item) => item.id === guardianId), [guardianId, recipients.data]);
  const selectedStudents = useMemo(() => recipients.data?.students.filter((item) => studentIds.includes(item.id)) ?? [], [studentIds, recipients.data]);

  const refresh = async () => { await client.invalidateQueries({ queryKey: ["school", user.id, org.id, "portal-access"] }); };
  async function createInvitations(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(""); setBusy(true);
    try {
      if (!identityVerified) throw new Error("Confirme a identidade e o contato antes de emitir convites.");
      let invitations: Array<Record<string, unknown>>;
      if (kind === "student") {
        if (!selectedStudents.length) throw new Error("Selecione ao menos um aluno.");
        if (selectedStudents.length > 1 && (selectedStudents.some((item) => !item.email) || recipientUsername.trim())) throw new Error("Para envio em lote, cada aluno precisa ter um e-mail cadastrado e confirmado.");
        if (selectedStudents.length === 1 && !selectedStudents[0].email && !recipientUsername.trim()) throw new Error("Informe o e-mail cadastrado ou um usuário emitido pela escola.");
        invitations = selectedStudents.map((student) => {
          const isMinor = minor(student.dateOfBirth);
          if (isMinor && !childApproval) throw new Error(`A conta individual de ${student.fullName} exige autorização explícita da escola.`);
          if (isMinor && financialAccess) throw new Error(`O escopo financeiro não pode ser liberado para a conta individual de ${student.fullName}.`);
          if (isMinor && contractAccess) throw new Error(`A conta individual de ${student.fullName} não pode gerenciar contratos.`);
          return {
            recipientName: student.fullName, recipientEmail: student.email, recipientUsername: selectedStudents.length === 1 && !student.email ? recipientUsername.trim().toLowerCase() : null,
            identityVerified: true,
            accesses: [{ kind: "student", studentId: student.id, guardianId: null, personalAccess: true,
              academicAccess, financialAccess: financialAccess && !isMinor, contractAccess, childAccountAuthorized: isMinor, relationshipVerified: false } satisfies Grant],
          };
        });
      } else {
        if (!guardian) throw new Error("Selecione um responsável.");
        if (!guardian.email && !recipientUsername.trim()) throw new Error("Informe o e-mail cadastrado ou um usuário emitido pela escola.");
        const accesses: Grant[] = [];
        if (!guardianStudentIds.length && !standaloneGuardian) throw new Error("Selecione um vínculo escolar ou marque conta sem acesso a alunos.");
        if (standaloneGuardian) {
          if (guardianRole !== "payer") accesses.push({ kind: "guardian", studentId: null, guardianId: guardian.id, personalAccess: false,
            academicAccess: false, financialAccess: false, contractAccess: false, childAccountAuthorized: false, relationshipVerified: false });
          if (guardianRole !== "guardian") accesses.push({ kind: "payer", studentId: null, guardianId: null, personalAccess: false,
            academicAccess: false, financialAccess: false, contractAccess: false, childAccountAuthorized: false, relationshipVerified: false });
        }
        for (const studentId of standaloneGuardian ? [] : guardianStudentIds) {
          const relation = guardian.dependents.find((item) => item.studentId === studentId);
          if (!relation) continue;
          if (guardianRole !== "payer" && (personalAccess || academicAccess || contractAccess)) {
            accesses.push({ kind: "guardian", studentId, guardianId: guardian.id, personalAccess, academicAccess, financialAccess: false,
              contractAccess, childAccountAuthorized: false, relationshipVerified: true });
          }
          if (guardianRole !== "guardian") {
            if (!relation.responsiblePayer) throw new Error(`${relation.studentName}: o cadastro escolar não identifica este responsável como pagador.`);
            accesses.push({ kind: "payer", studentId, guardianId: guardian.id, personalAccess: false, academicAccess: false,
              financialAccess: true, contractAccess: false, childAccountAuthorized: false, relationshipVerified: true });
          }
        }
        if (!accesses.length) throw new Error("Selecione informações pessoais/acadêmicas ou o acesso de pagador.");
        invitations = [{ recipientName: guardian.name, recipientEmail: guardian.email, recipientUsername: !guardian.email ? recipientUsername.trim().toLowerCase() : null,
          identityVerified: true, accesses }];
      }
      const result = z.object({ items: z.array(z.object({ id: z.string(), recipientName: z.string(), recipientEmail: z.string().nullable(), invitationUrl: z.string() })) })
        .parse(await post(`${root}/invitations`, user.csrf, { invitations }));
      setLinks((current) => [...result.items.map((item) => ({ id: item.id, label: item.recipientEmail ? `${item.recipientName} · ${item.recipientEmail}` : item.recipientName, url: item.invitationUrl })), ...current]);
      setNotice(`${result.items.length} convite(s) gerado(s). Copie os links agora; eles não serão exibidos novamente.`);
      setIdentityVerified(false); setRecipientUsername(""); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível emitir os convites."); }
    finally { setBusy(false); }
  }

  async function action(path: string, body?: unknown) {
    setBusy(true); setNotice("");
    try { await post(`${root}/${path}`, user.csrf, body); setNotice("Ação concluída."); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação."); }
    finally { setBusy(false); }
  }

  async function createRecovery(userId: string, name: string) {
    setBusy(true); setNotice("");
    try {
      const result = z.object({ id: z.string(), recipientName: z.string(), invitationUrl: z.string() }).parse(await post(`${root}/recovery`, user.csrf, { userId, identityVerified: true }));
      setLinks((current) => [{ id: result.id, label: `Recuperação · ${name}`, url: result.invitationUrl }, ...current]);
      setNotice("Link de recuperação válido por uma hora. Copie agora; ele não será exibido novamente."); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível criar o link de recuperação."); }
    finally { setBusy(false); }
  }

  if (query.isPending || recipients.isPending) return <div className="stock-page"><Loading>Carregando acessos do portal…</Loading></div>;
  if (query.isError || recipients.isError) return <div className="stock-page"><Feedback title="Acessos do portal indisponíveis" error/></div>;

  return <div className="school-page stock-page school-portal-access">
    <PageHeading title="Acesso ao portal do aluno" description="Gerencie convites, contas e escopos do portal. Confirme a identidade e o vínculo escolar antes de emitir um convite; nenhum e-mail é enviado automaticamente." />
    <div className="stock-actions"><a className="button" href={new URL('/portal/',import.meta.env.VITE_MARTIAL_ARTS_ORIGIN||'http://localhost:4322').href} target="_blank" rel="noopener noreferrer">Abrir Portal com login próprio</a></div>
    <SchoolTabs label="Administração do portal" idPrefix="portal-access" active={activeTab} onChange={setActiveTab}
      items={[{id:"invites",label:"Gerar convite"},{id:"accounts",label:"Contas e convites",count:query.data.accounts.length + query.data.invitations.length},{id:"requests",label:"Solicitações contratuais"}]}/>
    <SchoolTabPanel id="portal-access-panel-invites" tabId="portal-access-tab-invites" active={activeTab==="invites"}>
    <section className="school-panel">
      <h2>Emitir convites individuais ou em lote</h2>
      <form className="stock-form" onSubmit={createInvitations}>
        <label>Tipo de acesso<select value={kind} onChange={(event) => { studentSearch.reset(); setKind(event.target.value as "student" | "guardian"); setStudentIds([]); setGuardianStudentIds([]); setStandaloneGuardian(false); }}>
          <option value="student">Conta individual de aluno</option><option value="guardian">Responsável ou pagador</option>
        </select></label>
        {kind === "student" ? <>
          {studentSearch.field()}<label>Alunos (use Ctrl ou Command para selecionar vários)<select multiple size={Math.min(8, Math.max(3, recipients.data.students.length))} value={studentIds} onChange={(event) => setStudentIds(studentSearch.merge(studentIds, event.currentTarget))}>
            {recipients.data.students.filter(item => studentSearch.matches(item.fullName)).map((student) => <option key={student.id} value={student.id}>{student.fullName}{student.email ? ` · ${student.email}` : " · sem e-mail cadastrado"}</option>)}
          </select></label>
          {studentIds.length > 0 && <div className="school-action-row">
            <small>{studentIds.length} selecionado(s), incluindo os que estão fora da busca.</small>
            <button type="button" className="button" onClick={() => setStudentIds([])}>Limpar seleção</button>
          </div>}
          {studentIds.length === 1 && !selectedStudents[0]?.email && <label>Usuário emitido pela escola<input value={recipientUsername} onChange={(event) => setRecipientUsername(event.target.value)} minLength={3} maxLength={40} placeholder="ex.: aluno.silva"/></label>}
          <fieldset><legend>Dados liberados</legend>
            <label><input type="checkbox" checked readOnly disabled/> Dados pessoais básicos do próprio aluno</label>
            <label><input type="checkbox" checked={academicAccess} onChange={(event) => setAcademicAccess(event.target.checked)}/> Informações acadêmicas</label>
            <label><input type="checkbox" checked={financialAccess} onChange={(event) => setFinancialAccess(event.target.checked)}/> Escopo financeiro (sem painel financeiro nesta versão)</label>
            <label><input type="checkbox" checked={contractAccess} onChange={(event) => setContractAccess(event.target.checked)}/> Solicitar mudanças contratuais (alunos adultos)</label>
          </fieldset>
          <label className="stock-checks"><input type="checkbox" checked={childApproval} onChange={(event) => setChildApproval(event.target.checked)}/> A escola autorizou conta individual para os alunos menores selecionados</label>
          {studentIds.length > 1 && <small>O lote só pode usar e-mails cadastrados. Cada aluno receberá um link individual; links enviados ao mesmo e-mail podem ser ativados na mesma conta.</small>}
        </> : <>
          <label>Responsável<select value={guardianId} onChange={(event) => { setGuardianId(event.target.value); setGuardianStudentIds([]); setStandaloneGuardian(false); }} required><option value="">Selecione</option>{recipients.data.guardians.map((item) => <option key={item.id} value={item.id}>{item.name}{item.email ? ` · ${item.email}` : " · sem e-mail cadastrado"}</option>)}</select></label>
          {guardian && !guardian.email && <label>Usuário emitido pela escola<input value={recipientUsername} onChange={(event) => setRecipientUsername(event.target.value)} minLength={3} maxLength={40} placeholder="ex.: responsavel.silva"/></label>}
          <label>Perfil<select value={guardianRole} onChange={(event) => setGuardianRole(event.target.value as "guardian" | "payer" | "both")}>
            <option value="guardian">Responsável: dados pessoais e acadêmicos selecionados</option><option value="payer">Pagador: somente escopo financeiro</option><option value="both">Responsável e pagador</option>
          </select></label>
          <label className="stock-checks"><input type="checkbox" checked={standaloneGuardian} onChange={(event) => { setStandaloneGuardian(event.target.checked); setGuardianStudentIds([]); }}/> Criar conta sem liberar dados de alunos</label>
          {standaloneGuardian ? <small>A pessoa poderá entrar e acessar o próprio perfil. Autorize dependentes com um novo convite depois de confirmar os vínculos escolares.</small> : <>
            {guardianRole !== "payer" && <fieldset><legend>Dados escolares autorizados</legend>
              <label><input type="checkbox" checked={personalAccess} onChange={(event) => setPersonalAccess(event.target.checked)}/> Dados pessoais básicos</label>
              <label><input type="checkbox" checked={academicAccess} onChange={(event) => setAcademicAccess(event.target.checked)}/> Informações acadêmicas</label>
              <label><input type="checkbox" checked={contractAccess} onChange={(event) => setContractAccess(event.target.checked)}/> Solicitar mudanças contratuais</label>
            </fieldset>}
            <fieldset><legend>Vínculos confirmados no cadastro escolar</legend>{studentSearch.field()}{guardian?.dependents.filter(item => studentSearch.matches(item.studentName)).map((item) => <label key={item.studentId}>
              <input type="checkbox" checked={guardianStudentIds.includes(item.studentId)} onChange={(event) => setGuardianStudentIds((current) => event.target.checked ? [...current, item.studentId] : current.filter((id) => id !== item.studentId))}/>
              {item.studentName}{item.authorizedContact ? " · contato autorizado" : ""}{item.responsiblePayer ? " · pagador" : ""}
            </label>)}{guardian && !guardian.dependents.length && <small>Este responsável ainda não tem vínculos escolares confirmados.</small>}</fieldset>
          </>}
        </>}
        <label className="stock-checks"><input type="checkbox" required checked={identityVerified} onChange={(event) => setIdentityVerified(event.target.checked)}/> Confirmei a identidade da pessoa e o e-mail/usuário informado</label>
        <button className="button" disabled={busy}>{busy ? "Gerando…" : "Gerar convite"}</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {links.length > 0 && <section><h3>Links gerados (visíveis somente agora)</h3><ul className="portal-admin-links">{links.map((item) => <li key={item.id}><span>{item.label}</span><input readOnly aria-label={`Link para ${item.label}`} value={item.url}/><button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(item.url).then(() => setNotice("Link copiado."), () => setNotice("Não foi possível copiar automaticamente; selecione e copie o link."))}>Copiar</button></li>)}</ul></section>}
    </section>

    </SchoolTabPanel>

    <SchoolTabPanel id="portal-access-panel-accounts" tabId="portal-access-tab-accounts" active={activeTab==="accounts"}>
    <section className="school-panel"><h2>Contas e vínculos</h2>
      {query.data.accounts.length ? <SchoolTable label="Contas do portal do aluno" columns={["Conta", "Situação", "Acessos", "Ações"]}>{query.data.accounts.map((account) => <tr key={account.userId}>
        <td>{account.name}<br/><small>{account.email ?? account.username ?? "Sem identificador de login"}</small></td><td><SchoolStatus tone={account.status === "active" ? "positive" : account.status === "suspended" ? "danger" : "warning"}>{statusLabel(account.status)}</SchoolStatus></td>
        <td>{account.access.map((access) => <div key={access.id}>{access.kind === "student" ? "Aluno" : access.kind === "guardian" ? "Responsável" : "Pagador"}{access.studentName ? ` · ${access.studentName}` : access.guardianName ? ` · ${access.guardianName}` : ""}<br/><small>{[access.personalAccess && "pessoal", access.academicAccess && "acadêmico", access.financialAccess && "financeiro", access.contractAccess && "contratual"].filter(Boolean).join(" · ") || "sem escopo de aluno"}</small><br/>{access.revokedAt === null && <button className="text-button" type="button" disabled={busy} onClick={() => void action(`access/${access.id}/revoke`)}>Revogar vínculo</button>}</div>)}</td>
        <td className="portal-admin-actions"><button className="button" disabled={busy} onClick={() => void action(`accounts/${account.userId}/status`, { status: account.status === "active" ? "suspended" : "active" })}>{account.status === "active" ? "Suspender" : "Reativar"}</button>
          <button className="button" disabled={busy} onClick={() => void action(`accounts/${account.userId}/sessions/revoke`)}>Encerrar sessões</button>
          <button className="button" disabled={busy} onClick={() => void createRecovery(account.userId, account.name)}>Gerar recuperação</button></td>
      </tr>)}</SchoolTable> : <p>Nenhuma conta ativada ainda.</p>}
      {query.data.accountsHasMore && <p>Exibindo as 200 primeiras contas.</p>}
    </section>

    <section className="school-panel"><h2>Convites</h2>
      {query.data.invitations.length ? <SchoolTable label="Convites do portal do aluno" columns={["Pessoa", "Tipo", "Situação", "Validade", "Ações"]}>{query.data.invitations.map((invite) => <tr key={invite.id}>
        <td>{invite.recipientName}<br/><small>{invite.recipientEmail ?? invite.recipientUsername}</small></td><td>{invite.purpose === "recovery" ? "Recuperação" : "Ativação"}</td><td><SchoolStatus tone={invite.status === "pending" ? "warning" : invite.status === "used" ? "positive" : invite.status === "revoked" ? "danger" : "neutral"}>{statusLabel(invite.status)}</SchoolStatus></td><td>{new Date(invite.expiresAt).toLocaleString("pt-BR")}</td>
        <td>{invite.status === "pending" && <><button className="button" disabled={busy} onClick={() => void (async () => { setBusy(true); try { const result = z.object({ invitationUrl: z.string() }).parse(await post(`${root}/invitations/${invite.id}/regenerate`, user.csrf)); setLinks((items) => [{ id: `${invite.id}-new`, label: invite.recipientName, url: result.invitationUrl }, ...items]); setNotice("Novo link criado. Copie agora; ele não será exibido novamente."); await refresh(); } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível regenerar."); } finally { setBusy(false); } })()}>Gerar novo link</button>
          <button className="button" disabled={busy} onClick={() => void action(`invitations/${invite.id}/revoke`)}>Revogar convite</button></>}</td>
      </tr>)}</SchoolTable> : <p>Nenhum convite emitido.</p>}
    </section>
    </SchoolTabPanel>

    <SchoolTabPanel id="portal-access-panel-requests" tabId="portal-access-tab-requests" active={activeTab==="requests"}>
      <PortalContractRequests org={org} user={user}/>
    </SchoolTabPanel>
  </div>;
}
