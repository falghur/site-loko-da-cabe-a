import { useEffect, useState } from "react";

type Mode = "home" | "login" | "activate" | "recover" | "profile";
type User = { id: string; name: string; email: string | null; username: string | null };
type Dependent = {
  id: string; fullName: string; preferredName: string | null; dateOfBirth: string;
  personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; childAccountAuthorized: boolean;
};
type AuthState = { user: User; csrf: string };

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/portal/${path}`, {
    ...init, credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    const message = data && typeof data === "object" && "erro" in data && typeof data.erro === "string" ? data.erro : "Não foi possível concluir. Tente novamente.";
    throw new Error(message);
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

function takeFragment(): string {
  const token = window.location.hash.slice(1);
  if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}

export function PortalApp({ mode, studentId }: { mode: Mode; studentId?: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [dependents, setDependents] = useState<Dependent[]>([]);
  const [inviteToken, setInviteToken] = useState("");
  const [inviteInfo, setInviteInfo] = useState<{ recipientName: string; requiresExistingPassword: boolean } | null>(null);
  const [profile, setProfile] = useState<{ id: string; name: string; preferredName: string | null; dateOfBirth: string } | null>(null);
  const [academic, setAcademic] = useState<{ enrollments: Array<{ id: string; status: string; startDate: string; endDate: string | null; disciplineName: string | null }> } | null>(null);

  useEffect(() => {
    if (mode === "activate" || mode === "recover") {
      const token = takeFragment(); setInviteToken(token);
      if (!token) { setMessage("O link está incompleto. Abra o link recebido da escola ou solicite outro."); return; }
      if (mode === "activate") void api<{ recipientName: string; requiresExistingPassword: boolean }>("auth/activation/inspect", {
        method: "POST", body: JSON.stringify({ token }),
      }).then(setInviteInfo).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Link indisponível."));
      return;
    }
    if (mode === "login") return;
    let cancelled = false;
    void api<AuthState>("auth/me").then(async (current) => {
      if (cancelled) return;
      setAuth(current);
      const result = await api<{ dependents: Dependent[] }>("dependents");
      if (!cancelled) setDependents(result.dependents);
    }).catch((error: unknown) => { if (!cancelled) setMessage(error instanceof Error ? error.message : "Entre novamente no portal."); });
    return () => { cancelled = true; };
  }, [mode]);

  useEffect(() => {
    if (!studentId || !auth || !dependents.length) return;
    const target = dependents.find((item) => item.id === studentId);
    if (!target) { setMessage("Este perfil não está disponível para sua conta."); return; }
    if (target.personalAccess) void api<typeof profile>(`dependents/${encodeURIComponent(studentId)}/profile`).then(setProfile).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Perfil indisponível."));
    if (target.academicAccess) void api<typeof academic>(`dependents/${encodeURIComponent(studentId)}/academic`).then(setAcademic).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Informações acadêmicas indisponíveis."));
  }, [auth, dependents, studentId]);

  async function submit(event: React.SyntheticEvent<HTMLFormElement>, action: (values: FormData) => Promise<void>) {
    event.preventDefault(); setMessage(""); setBusy(true);
    try { await action(new FormData(event.currentTarget)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente."); }
    finally { setBusy(false); }
  }

  if (mode === "login") return <section className="portal-panel"><p className="eyebrow">Área reservada</p><h1>Entrar no portal</h1>
    <p>Use o e-mail ou usuário fornecido pela escola.</p>
    <form onSubmit={(event) => submit(event, async (values) => {
      const challenge = await api<{ csrf: string }>("auth/challenge");
      await api("auth/login", { method: "POST", headers: { "X-CSRF-Token": challenge.csrf }, body: JSON.stringify({ identifier: values.get("identifier"), password: values.get("password") }) });
      window.location.assign("/portal/");
    })}>
      <label>E-mail ou usuário<input name="identifier" autoComplete="username" required maxLength={254}/></label>
      <label>Senha<input type="password" name="password" autoComplete="current-password" required maxLength={1024}/></label>
      <button className="button" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
    </form><p><a href="/portal/recuperar-acesso/">Tenho um link de recuperação</a></p><p role="alert">{message}</p>
  </section>;

  if (mode === "activate") return <section className="portal-panel"><p className="eyebrow">Acesso individual</p><h1>Ativar acesso</h1>
    {inviteInfo && <><p>Este convite foi preparado para <strong>{inviteInfo.recipientName}</strong>.</p>
      <form onSubmit={(event) => submit(event, async (values) => {
        if (!inviteInfo.requiresExistingPassword && values.get("password") !== values.get("passwordConfirm")) throw new Error("As senhas não conferem.");
        const body = inviteInfo.requiresExistingPassword
          ? { token: inviteToken, existingPassword: values.get("existingPassword") }
          : { token: inviteToken, password: values.get("password") };
        await api("auth/activation/complete", { method: "POST", body: JSON.stringify(body) }); window.location.assign("/portal/");
      })}>
        {inviteInfo.requiresExistingPassword ? <label>Senha da sua conta existente<input type="password" name="existingPassword" autoComplete="current-password" required maxLength={1024}/></label> : <>
          <label>Crie uma senha (mínimo de 14 caracteres)<input type="password" name="password" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
          <label>Repita a senha<input type="password" name="passwordConfirm" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
        </>}
        <button className="button" disabled={busy}>{busy ? "Ativando…" : "Ativar acesso"}</button>
      </form></>}
    <p role="alert">{message}</p></section>;

  if (mode === "recover") return <section className="portal-panel"><p className="eyebrow">Acesso individual</p><h1>Redefinir senha</h1>
    <p>Escolha uma nova senha para sua conta do portal.</p><form onSubmit={(event) => submit(event, async (values) => {
      if (values.get("password") !== values.get("passwordConfirm")) throw new Error("As senhas não conferem.");
      await api("auth/recovery/complete", { method: "POST", body: JSON.stringify({ token: inviteToken, password: values.get("password") }) });
      window.location.assign("/portal/login/?recuperado=1");
    })}>
      <label>Nova senha (mínimo de 14 caracteres)<input type="password" name="password" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
      <label>Repita a senha<input type="password" name="passwordConfirm" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
      <button className="button" disabled={busy}>{busy ? "Salvando…" : "Salvar nova senha"}</button>
    </form><p role="alert">{message}</p></section>;

  if (!auth) return <section className="portal-panel"><h1>Portal do aluno</h1><p role={message ? "alert" : "status"}>{message || "Verificando acesso…"}</p>{message && <a className="button" href="/portal/login/">Ir para entrar</a>}</section>;

  if (mode === "profile") {
    if (!studentId) return <section className="portal-panel"><p className="eyebrow">Portal do aluno</p><h1>Minha conta</h1>
      <a href="/portal/">Voltar aos acessos</a><div className="portal-card"><p><strong>{auth.user.name}</strong></p>
        {auth.user.email && <p>E-mail: {auth.user.email}</p>}{auth.user.username && <p>Usuário: {auth.user.username}</p>}</div>
      <h2>Alterar senha</h2><form onSubmit={(event) => submit(event, async (values) => {
        if (values.get("newPassword") !== values.get("passwordConfirm")) throw new Error("As senhas não conferem.");
        await api("auth/password/change", { method: "POST", headers: { "X-CSRF-Token": auth.csrf }, body: JSON.stringify({ currentPassword: values.get("currentPassword"), newPassword: values.get("newPassword") }) });
        setMessage("Senha alterada. As outras sessões do portal foram encerradas.");
      })}>
        <label>Senha atual<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={1024}/></label>
        <label>Nova senha (mínimo de 14 bytes)<input type="password" name="newPassword" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
        <label>Repita a nova senha<input type="password" name="passwordConfirm" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
        <button className="button" disabled={busy}>{busy ? "Salvando…" : "Alterar senha"}</button>
      </form><p role="status">{message}</p></section>;
    const target = dependents.find((item) => item.id === studentId);
    return <section className="portal-panel"><p className="eyebrow">Portal do aluno</p><h1>{target?.preferredName || target?.fullName || "Perfil"}</h1>
      <a href="/portal/">Voltar aos acessos</a>{profile && <div className="portal-card"><h2>Dados pessoais</h2><p>Nome: {profile.name}</p>{profile.preferredName && <p>Nome de preferência: {profile.preferredName}</p>}<p>Data de nascimento: {profile.dateOfBirth.split("-").reverse().join("/")}</p></div>}
      {target?.academicAccess && <div className="portal-card"><h2>Informações acadêmicas</h2>{academic ? academic.enrollments.length ? <ul>{academic.enrollments.map((enrollment) => <li key={enrollment.id}>{enrollment.disciplineName ?? "Modalidade"} · {enrollment.status === "active" ? "Ativa" : enrollment.status === "suspended" ? "Suspensa" : "Encerrada"} · início {enrollment.startDate.split("-").reverse().join("/")}</li>)}</ul> : <p>Não há matrículas para exibir.</p> : <p>Carregando…</p>}</div>}
      {target?.financialAccess && <div className="portal-card"><h2>Acesso financeiro</h2><p>O acesso financeiro está autorizado pela escola. Entre em contato com a secretaria para consultar informações.</p></div>}
      <p role="alert">{message}</p></section>;
  }

  return <section className="portal-panel"><p className="eyebrow">Área reservada</p><h1>Olá, {auth.user.name}</h1>
    <div className="portal-toolbar"><a href="/portal/perfil/">Minha conta</a><button className="text-button" disabled={busy} onClick={async () => {
      setBusy(true); setMessage("");
      try { await api("auth/logout", { method: "POST", headers: { "X-CSRF-Token": auth.csrf } }); window.location.assign("/portal/login/"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível sair."); setBusy(false); }
    }}>Sair</button></div>
    <h2>Acessos escolares</h2>
    {dependents.length ? <div className="portal-grid">{dependents.map((item) => <article className="portal-card" key={item.id}>
      <h3>{item.preferredName || item.fullName}</h3>
      <ul>{item.personalAccess && <li>Dados pessoais</li>}{item.academicAccess && <li>Informações acadêmicas</li>}{item.financialAccess && <li>Acesso financeiro autorizado</li>}</ul>
      <a className="button" href={`/portal/alunos/${encodeURIComponent(item.id)}/`}>Abrir acesso</a>
    </article>)}</div> : <p>A escola ainda não vinculou um aluno a esta conta.</p>}
    <p role="alert">{message}</p>
  </section>;
}
