import {Curriculum} from "./Curriculum";
import { Experience, Referral, TrainingShelf, type Catalog, type Lesson } from "./TrainingShelf";
import { PortalPushPreferences } from "./PortalPushPreferences";
import { portalRoute } from "../lib/portal-navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { StudentPass, type StudentCard } from "./StudentPass";
import { ClassCalendar } from "./ClassCalendar";

type Mode = "home" | "login" | "activate" | "recover" | "profile" | "attendance" | "schedule" | "progression" | "achievements" | "events" | "certificates" | "card" | "financial" | "notifications" | "library";
type Certificate = { id:string; certificateType:"participation"|"completion"; status:"active"|"revoked"; issuedAt:string; revokedAt:string|null; certificateTitle:string; eventName:string; eventDate:string; workloadHours:string };
type SchoolEvent = {participationNotes?:string;timezone:string;id:string;name:string;description:string;eventType:string;startsAt:string;endsAt:string;location:string;capacity:number|null;confirmedCount:number;paid:boolean;priceCents:number;state:string;disciplineId:string|null;disciplineName:string|null;registrationOpensAt:string;registrationClosesAt:string;registration:{id:string;status:string;attendanceStatus:string;participationConfirmedAt:string|null;chargeId:string|null}|null};
type Achievement = { id:string; achievementId:string; definition:{name:string;description:string;icon:string;disciplineId:string|null}; awardedOn:string; message:string };
type UpcomingAchievement = { id:string; name:string; description:string; icon:string; disciplineId:string|null; rule:string; threshold:number; progress:number };
type AchievementData = { promotions?:{id:string;disciplineId:string;discipline:string;name:string;color:string|null;day:string}[];birthday?:boolean;canSuggest?:boolean;challenges?:{id:string;title:string;target:number;total:number;ends:string}[]; years?:Array<{year:number;kind:string;total:number}>;canExport?:boolean; awards:Achievement[]; upcoming:UpcomingAchievement[] };
const achievementSymbols: Record<string, string> = { Award: "✦", Medal: "✧", Star: "★", Shield: "⬡", Heart: "♥", Target: "◎" };
type User = { id: string; name: string; email: string | null; username: string | null };
type AttendanceSummary = { recorded: number; attended: number; monthlyRecorded: number; monthlyAttended: number; monthlyPercentage: number | null };
type Contract = { planName:string; startsOn:string; endsOn:string|null; modalities:Array<{disciplineId:string;name:string;weeklyLessons:number;slots:Array<{className:string;weekday:number;startsAt:string;endsAt:string}>}> };
type Enrollment = {
  id: string; disciplineId: string; disciplineName: string; status: string; startDate: string; endDate: string | null;
  practiceMonths: number; graduation: { id: string; name: string; color: string | null; date: string } | null;
  attendance: AttendanceSummary; agreements:Contract[];
};
type Academic = {
  student: { id: string; name: string };
  enrollments: Enrollment[];
  attendance: AttendanceSummary;
  classes: Array<{ classId: string; className: string; disciplineId: string; disciplineName: string; location: string | null;
    weekday: number | null; startsAt: string | null; endsAt: string | null }>;
  nextClass: { classId: string; className: string; disciplineId: string; disciplineName: string; location: string | null;
    date: string; startsAt: string; endsAt: string; status: string } | null;
};
type AttendanceData = {
  items: Array<{ date: string; sessionStatus: string; className: string; disciplineId: string; disciplineName: string; startsAt: string; status: string }>;
  modalities: Array<{ disciplineId: string; disciplineName: string } & AttendanceSummary>;
  limited: boolean;
};
export type ScheduleData = {
  changes?: NonNullable<Academic["nextClass"]>[];
  classes: Academic["classes"];
  upcoming: NonNullable<Academic["nextClass"]>[];
  nextClass: Academic["nextClass"];
  limited: boolean;
};
type AssessmentScale = { type: "numeric"; min: number; max: number } | { type: "qualitative"; options: string[] };
type SharedAssessment = {
  id: string; disciplineId: string; assessedOn: string; templateId: string; feedback: string;
  template: { name: string; levelName: string; criteria: Array<{ id: string; name: string; scale: AssessmentScale }> };
  results: Record<string, string | number>;
};
type ProgressionData = {
  assessments: SharedAssessment[];
  modalities: Array<{ disciplineId: string; disciplineName: string;
    journey?:Array<{id:string;name:string;color:string|null;months:number|null}>;
    tenure: { status: 'training'|'ready'|'maximum'|'missing'|'review'; next: string | null; due: string | null;
      months: number | null; elapsed: number | null; remaining: number | null; percent: number | null };
    current: { id: string; name: string; color: string | null; date: string } | null }>;
  events: Array<{ id: string; disciplineId: string; disciplineName: string; previousLevel: string | null; newLevel: string; newLevelId:string; certificates?:string[]; promotionDate: string; eventType: string }>;
  limited: boolean;
};
type LibraryMaterial = Lesson;
type RoutineExercise = {id:string;displayOrder:number;name:string;instructions:string;sets:number|null;repetitions:number|null;durationSeconds:number|null;restSeconds:number|null;referencedMaterialId:string|null;supervision:"independent"|"guardian"|"instructor"|"theoretical";material:LibraryMaterial|null;completedAt:string|null};
type TrainingRoutine = {id:string;title:string;description:string;audience:"all"|"adult"|"child";estimatedMinutes:number|null;weeklyFrequency:number|null;state:"draft"|"published"|"archived";revision:number;targets:Array<{disciplineId:string;disciplineName:string;graduationId:string;graduationName:string;classId:string|null;className:string|null}>;exercises:RoutineExercise[]};
type TrainingSession = {id:string;routineId:string;disciplineId:string;routineRevision:number;routineSnapshot:{title:string;description:string;estimatedMinutes:number|null;weeklyFrequency:number|null};startedAt:string;completedAt:string|null;exerciseRows:Array<{exerciseId:string;displayOrder:number;exerciseSnapshot:Omit<RoutineExercise,"material"|"completedAt">;completedAt:string|null;material:LibraryMaterial|null}>};
type RoutineData = {study?:Catalog["study"];available:boolean;canRecord:boolean;routines:TrainingRoutine[];sessions:TrainingSession[];counts:Array<{disciplineId:string;completedCount:number}>};
type LibraryData = Catalog & { available: boolean; items: LibraryMaterial[]; routines:RoutineData; restriction?: {message:string;detail?:Array<{disciplineName?:string;reason:string;dueDate?:string}>;financialLink?:string} };
type Dependent = {
  id: string; fullName: string; preferredName: string | null; dateOfBirth: string;
  personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; contractAccess: boolean; childAccountAuthorized: boolean;
};
type AuthState = { user: User; csrf: string };
type FinancialData = {
  students: Array<{ id: string; name: string }>;
  contracts: Array<{ id: string; studentId: string; studentName: string; planName: string; agreedCents: string; intervalMonths: number; startsOn: string; endsOn: string | null; dueDay: number; active: boolean; modalities: Array<{ name: string; weeklyLessons: number }> }>;
  charges: Array<{ id: string; studentId: string; studentName: string; description: string; kind: string; periodStart: string | null; dueDate: string; originalCents: string; discountCents: string; discountReason: string | null; discountSource: string; discountSnapshot: { familyGroupName?: string; discountPercent?: number } | null; cancelledAt: string | null; paidCents: string; payments: Array<{ amountCents: string; paymentDate: string; method: string; reversedAt: string | null; reversalReason: string | null }> }>;
  purchases: Array<{ id: string; studentId: string; studentName: string; purchasedAt: string; amountCents: string; orderStatus: string | null; pickupExpiresAt: string | null; reversed: boolean; items: Array<{ name: string; quantity: number; unitCents: string }> }>;
};

class SessionExpiredError extends Error {}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/portal/${path}`, {
    ...init, credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  if ((path === "auth/me" || init.signal) && response.status === 401) throw new SessionExpiredError();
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

type Route = { mode: Mode; studentId?: string };
type StudentProfile = { id: string; name: string; preferredName: string | null; dateOfBirth: string };
type ContractOverview = { contracts: Contract[]; requests: Array<{ id: string; type: string; description: string; status: string }> };
type Inbox = { items: PortalNotification[]; unreadCount: number };

async function loadPortal({ mode, studentId }: Route, preferred: string, signal: AbortSignal) {
  const get = <T,>(path: string) => api<T>(path, { signal });
  const auth = await get<AuthState>("auth/me");
  const { dependents } = await get<{ dependents: Dependent[] }>("dependents");
  const selected = dependents.find(item => item.id === (studentId || preferred)) ??
    (studentId ? undefined : dependents.find(item => item.academicAccess) ?? dependents[0]);
  const id = encodeURIComponent(selected?.id ?? "");
  const base = `dependents/${id}/`;
  const academicAccess = selected?.academicAccess;
  const home = mode === "home";
  const profilePage = mode === "profile" && !!studentId;
  const errors: string[] = [];
  async function read<T>(path: string): Promise<T | null> {
    try { return await get<T>(path); }
    catch (error) {
      if (signal.aborted || error instanceof SessionExpiredError || error instanceof TypeError) throw error;
      errors.push(error instanceof Error ? error.message : "Não foi possível consultar a escola.");
      return null;
    }
  }
  const [academic, schedule, achievements, events, attendance, progression, certificates,
    card, profile, contract, financial, materials, routines, inbox] = await Promise.all([
    academicAccess && (home || profilePage || mode === "attendance" || mode === "schedule" || mode === "achievements")
      ? read<Academic>(base + "academic") : null,
    academicAccess && (home || mode === "schedule") ? read<ScheduleData>(base + "schedule") : null,
    academicAccess && (home || mode === "achievements") ? read<AchievementData>(base + "achievements") : null,
    academicAccess && (home || mode === "events" || mode === "schedule") ? read<SchoolEvent[]>(base + "events") : null,
    academicAccess && mode === "attendance" ? read<AttendanceData>(base + "attendance") : null,
    academicAccess && mode === "progression" ? read<ProgressionData>(base + "progression") : null,
    academicAccess && mode === "certificates" ? read<Certificate[]>(base + "certificates") : null,
    academicAccess && mode === "card" ? read<StudentCard>(base + "card") : null,
    profilePage && selected?.personalAccess ? read<StudentProfile>(base + "profile") : null,
    profilePage && selected?.contractAccess ? read<ContractOverview>(base + "contract") : null,
    mode === "financial" || (home && selected?.financialAccess) ? read<FinancialData>("financial") : null,
    academicAccess && mode === "library" ? read<Omit<LibraryData,"routines">>("training-library/" + id) : null,
    academicAccess && mode === "library" ? read<RoutineData>("training-routines/" + id) : null,
    read<Inbox>("notifications"),
  ]);
  if (studentId && !selected) errors.push("Este perfil não está disponível para sua conta.");
  return { auth, dependents, selectedStudentId: selected?.id ?? "", academic, schedule, achievements,
    events, attendance, progression, certificates, card, profile, contract, financial, inbox,
    library: materials && routines ? { ...materials, routines } : null, error: [...new Set(errors)].join(" ") };
}

type Screen = Awaited<ReturnType<typeof loadPortal>>;
type Navigate = (url: URL, preferred?: string, push?: boolean) => Promise<void>;

export function PortalApp({mode, studentId}: Route) {
  const guest = mode === "login" || mode === "activate" || mode === "recover";
  const [screen, setScreen] = useState<{ route: Route; data: Screen; key: number } | null>(null);
  const [error, setError] = useState("");
  const retry = useRef<(() => void) | null>(null);
  const pending = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const selectedStudent = useRef("");
  const navigate = useCallback<Navigate>(async (url, preferred = "", push = true) => {
    const route = portalRoute(url);
    if (!route) { location.replace(url); return; }
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setError("");
    try {
      const data = await loadPortal(route, preferred, request.signal);
      if (request.signal.aborted) return;
      if (push && url.href !== location.href) {
        if (/^\/portal\/login\/?$/.test(location.pathname)) history.replaceState(null, "", url);
        else {history.replaceState({...history.state,y:window.scrollY},""); history.pushState(null, "", url);}
      }
      retry.current = null;
      selectedStudent.current = data.selectedStudentId;
      document.title = route.title + " | Shen Zhen Tao";
      setScreen({ route, data, key: ++sequence.current });
    } catch (cause) {
      if (request.signal.aborted) return;
      if (cause instanceof SessionExpiredError) {
        setScreen(null);
        location.replace("/portal/login/");
        return;
      }
      setScreen(null);
      retry.current = () => void navigate(url, preferred, push);
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        "Não foi possível conectar à escola. Verifique sua conexão.");
    }
  }, []);

  useEffect(() => {
    const restore = () => {
      if (mode === "recover" && location.hash) return;
      const url = new URL(location.href);
      url.hash = "";
      void navigate(url, selectedStudent.current, false);
    };
    if (!guest) restore();
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      pending.current?.abort();
    };
  }, [guest, mode, navigate]);

  useEffect(() => {
    if (!screen || (!guest && screen.key === 1)) return;
    window.scrollTo({ top: history.state?.y??0, behavior: "instant" });
    document.getElementById("portal-content")?.focus({ preventScroll: true });
  }, [guest, screen]);

  if (error) return <section className="portal-panel"><p role="alert">{error}</p>
    <button className="button" onClick={() => retry.current?.()}>Tentar novamente</button>
  </section>;
  if (!screen && guest) return <PortalPage mode={mode} studentId={studentId} navigate={navigate}/>;
  if (!screen) return <div className="portal-entry" aria-busy="true" aria-label="Portal do aluno"/>;
  return <div onClick={event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (!link?.hasAttribute("href") || link.target || link.hasAttribute("download")) return;
    const url = new URL(link.href);
    if (!portalRoute(url)) return;
    event.preventDefault();
    void navigate(url, screen.data.selectedStudentId);
  }}>
    <PortalPage key={screen.key} {...screen.route} data={screen.data} navigate={navigate}/>
  </div>;
}

function PortalPage({ mode, studentId, data, navigate }: Route & { data?: Screen; navigate: Navigate }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [schoolEvents, setSchoolEvents] = useState(data?.events ?? null);
  const [library, setLibrary] = useState(data?.library ?? null);
  const [linkMode, setLinkMode] = useState<"request" | "reset" | "sent">("request");
  const [inviteToken, setInviteToken] = useState("");
  const [inviteInfo, setInviteInfo] = useState<{ recipientName: string; requiresExistingPassword: boolean } | null>(null);
  useEffect(() => {
    if (mode === "login" && new URLSearchParams(location.search).get("recuperado") === "1") {
      setMessage("Senha atualizada. Entre usando a nova senha.");
    }
    if (mode === "recover") {
      const readLink = () => {
        const fragment = location.hash.slice(1);
        if (!fragment) return;
        history.replaceState(null, "", location.pathname);
        const valid = /^[A-Za-z0-9_-]{43}$/.test(fragment);
        setMessage("");
        if (!valid) { setMessage("Link inválido. Solicite outro link."); return; }
        setInviteToken(fragment);
        setLinkMode("reset");
      };
      readLink();
      window.addEventListener("hashchange", readLink);
      return () => window.removeEventListener("hashchange", readLink);
    }
    if (mode === "activate") {
      const token = takeFragment(); setInviteToken(token);
      if (!token) { setMessage("O link está incompleto. Abra o link recebido da escola ou solicite outro."); return; }
      void api<{ recipientName: string; requiresExistingPassword: boolean }>("auth/activation/inspect", {
        method: "POST", body: JSON.stringify({ token }),
      }).then(setInviteInfo).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Link indisponível."));
      return;
    }
  }, [mode]);

  async function submit(event: React.SyntheticEvent<HTMLFormElement>, action: (values: FormData) => Promise<void>) {
    event.preventDefault(); setMessage(""); setBusy(true);
    try { await action(new FormData(event.currentTarget)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente."); }
    finally { setBusy(false); }
  }

  if (mode === "login") return <div className="portal-login-layout">
    <aside className="portal-login-brand">
      <img className="portal-login-art" src="/images/tradicao.webp" alt=""/>
      <div><span>Shen Zhen Tao</span><p>Sua jornada marcial em um espaço sereno e organizado.</p></div>
    </aside>
    <section className="portal-panel portal-login-panel"><div className="portal-login-title"><p className="eyebrow">Alunos e responsáveis</p><PortalThemeToggle/></div><h1>Entrar no portal</h1>
    <p>Use o e-mail ou usuário fornecido pela escola.</p>
    <form onSubmit={(event) => submit(event, async (values) => {
      const challenge = await api<{ csrf: string }>("auth/challenge");
      await api("auth/login", { method: "POST", headers: { "X-CSRF-Token": challenge.csrf }, body: JSON.stringify({ identifier: values.get("identifier"), password: values.get("password") }) });
      await navigate(new URL("/portal/", location.origin));
    })}>
      <label>E-mail ou usuário<input name="identifier" autoComplete="username" required maxLength={254}/></label>
      <label>Senha<input type="password" name="password" autoComplete="current-password" required maxLength={1024}/></label>
      <button className="button" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
    </form><p><a href="/portal/recuperar-acesso/">Esqueci minha senha</a></p><p role="alert">{message}</p>
  </section></div>;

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

  if (mode === "recover" && linkMode !== "reset") return <section className="portal-panel">
    <div className="portal-login-title"><p className="eyebrow">Portal do aluno</p><PortalThemeToggle/></div>
    {linkMode === "request" && <>
      <h1>Esqueci minha senha</h1>
      <p>Informe seu e-mail ou usuário para receber um link de redefinição de senha.</p>
      <form onSubmit={event => submit(event, async values => {
        const challenge = await api<{ csrf: string }>("auth/challenge");
        await api("auth/recovery/request", { method: "POST", headers: { "X-CSRF-Token": challenge.csrf },
          body: JSON.stringify({ identifier: values.get("identifier") }) });
        setLinkMode("sent");
      })}>
        <label>E-mail ou usuário<input name="identifier" autoComplete="username" required maxLength={254}/></label>
        <button className="button" disabled={busy}>{busy ? "Enviando…" : "Enviar link de recuperação"}</button>
      </form>
    </>}
    {linkMode === "sent" && <div role="status"><h1>Confira seu e-mail</h1>
      <p>Se houver uma conta apta à recuperação, enviaremos o link ao e-mail cadastrado. Ele vale por uma hora.</p>
      <p>Confira também a pasta de spam. Se não receber o link, procure a secretaria.</p>
    </div>}
    <p role="alert">{message}</p><a href="/portal/login/">Voltar ao login</a>
  </section>;

  if (mode === "recover") return <section className="portal-panel"><p className="eyebrow">Acesso individual</p><h1>Redefinir senha</h1>
    <p>Escolha uma nova senha para sua conta do portal.</p><form onSubmit={(event) => submit(event, async (values) => {
      if (values.get("password") !== values.get("passwordConfirm")) throw new Error("As senhas não conferem.");
      await api("auth/recovery/complete", { method: "POST", body: JSON.stringify({ token: inviteToken, password: values.get("password") }) });
      window.location.assign("/portal/login/?recuperado=1");
    })}>
      <label>Nova senha (mínimo de 14 caracteres)<input type="password" name="password" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
      <label>Repita a senha<input type="password" name="passwordConfirm" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
      <button className="button" disabled={busy}>{busy ? "Salvando…" : "Salvar nova senha"}</button>
    </form><p role="alert">{message}</p><a href="/portal/recuperar-acesso/">Solicitar outro link</a></section>;

  if (!data) return null;
  const { auth, dependents, selectedStudentId, financial, academic, attendance, schedule, progression,
    achievements, certificates: schoolCertificates, profile, card: studentCard, inbox } = data;
  const csrfToken = auth.csrf;
  const activeStudentId = studentId || selectedStudentId;
  async function logout() {
    setBusy(true); setMessage("");
    try { await api("auth/logout", { method: "POST", headers: { "X-CSRF-Token": csrfToken } }); window.location.assign("/portal/login/"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível sair."); setBusy(false); }
  }
  function changeStudent(nextId: string) {
    if (!studentId) {
      const url = new URL(location.href);
      url.hash = "";
      void navigate(url, nextId, false);
      return;
    }
    const suffix = location.pathname.split("/").filter(Boolean)[3] ?? "";
    const next = dependents.find(item => item.id === nextId);
    const path = next?.academicAccess && suffix ? suffix + "/" : "";
    void navigate(new URL(`/portal/alunos/${encodeURIComponent(nextId)}/${path}`, location.origin), nextId);
  }
  const shell = (content: ReactNode) => <PortalShell mode={mode} studentId={activeStudentId} user={auth.user} dependents={dependents}
    onStudentChange={changeStudent} onLogout={() => void logout()} busy={busy} unread={inbox?.unreadCount ?? null}>
    {data.error && <p role="alert">{data.error}</p>}{content}
  </PortalShell>;

  if (mode === "financial") return shell(<section className="portal-panel"><p className="eyebrow">Área reservada</p><h1>Financeiro da família</h1>
    <div className="portal-toolbar"><a href="/portal/">Voltar aos acessos</a><a href="/portal/perfil/">Minha conta</a></div>
    {financial && <FinancialDashboard data={financial}/>}
  </section>);

  if (mode === "notifications") return shell(<section className="portal-panel"><p className="eyebrow">Área reservada</p><h1>Notificações</h1>
    <div className="portal-toolbar"><a href="/portal/">Voltar aos acessos</a><a href="/portal/perfil/">Minha conta</a></div>
    {inbox && <NotificationCenter csrf={auth.csrf} initial={inbox.items}/>}</section>);

  if (mode === "profile") {
    if (!studentId) return shell(<section className="portal-panel portal-profile"><p className="eyebrow">Portal do aluno</p><h1>Minha conta</h1>
      <div className="portal-toolbar"><a href="/portal/">Voltar aos acessos</a></div><div className="portal-card"><p><strong>{auth.user.name}</strong></p>
        {auth.user.email && <p>E-mail: {auth.user.email}</p>}{auth.user.username && <p>Usuário: {auth.user.username}</p>}</div>
      <PortalPushPreferences csrf={auth.csrf}/><h2>Alterar senha</h2><form onSubmit={(event) => submit(event, async (values) => {
        if (values.get("newPassword") !== values.get("passwordConfirm")) throw new Error("As senhas não conferem.");
        await api("auth/password/change", { method: "POST", headers: { "X-CSRF-Token": auth.csrf }, body: JSON.stringify({ currentPassword: values.get("currentPassword"), newPassword: values.get("newPassword") }) });
        setMessage("Senha alterada. As outras sessões do portal foram encerradas.");
      })}>
        <label>Senha atual<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={1024}/></label>
        <label>Nova senha (mínimo de 14 bytes)<input type="password" name="newPassword" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
        <label>Repita a nova senha<input type="password" name="passwordConfirm" autoComplete="new-password" minLength={14} required maxLength={1024}/></label>
        <button className="button" disabled={busy}>{busy ? "Salvando…" : "Alterar senha"}</button>
      </form><p role="status">{message}</p></section>);
    const target = dependents.find((item) => item.id === studentId);
    return shell(<section className="portal-panel portal-profile"><p className="eyebrow">Portal do aluno</p><h1>{academic?.student.name || target?.preferredName || target?.fullName || "Resumo acadêmico"}</h1>
      <div className="portal-toolbar"><a href="/portal/">Voltar aos acessos</a><a href="/portal/perfil/">Minha conta</a></div>
      {profile && <div className="portal-card"><h2>Dados pessoais</h2><p>Nome: {profile.name}</p>{profile.preferredName && <p>Nome de preferência: {profile.preferredName}</p>}<p>Data de nascimento: {formatDate(profile.dateOfBirth)}</p></div>}
      {target?.contractAccess && data.contract && <ContractRequests initial={data.contract} studentId={studentId} csrf={auth.csrf}/>}
      {target?.academicAccess && academic && <AcademicDashboard academic={academic} />}
      {!target?.academicAccess && <p role="alert">Este acesso não permite consultar informações acadêmicas.</p>}
      <p role="alert">{message}</p></section>);
  }
  const target = studentId ? dependents.find((item) => item.id === studentId) : undefined;
  if (mode === "card") {
    return shell(<section className="portal-panel">
      <h1>Minha Carteirinha</h1>
      {target?.academicAccess && studentId
        ? studentCard && <StudentPass card={studentCard}/>
        : <p role="alert">Este acesso não permite consultar a carteirinha.</p>}
    </section>);
  }

  if (mode === "attendance" || mode === "schedule" || mode === "progression" || mode === "achievements" || mode === "events" || mode === "certificates" || mode === "library") {
    if (!studentId) return <section className="portal-panel"><h1>Área acadêmica</h1><p role="alert">Selecione um aluno para consultar estas informações.</p></section>;
    return shell(<section className="portal-panel">
      <p className="eyebrow">{academic?.student.name || target?.preferredName || target?.fullName || "Área acadêmica"}</p>
      <h1>{{library:"Minha graduação", attendance:"Minha frequência", schedule:"Minha agenda", progression:"Minha graduação", achievements:"Desafios e conquistas", events:"Eventos da escola", certificates:"Certificados"}[mode]}</h1>
      <div className="portal-toolbar"><a href={`/portal/alunos/${encodeURIComponent(studentId)}/`}>Resumo acadêmico</a><a href="/portal/">Trocar aluno</a></div>
      {!target?.academicAccess && <p role="alert">Este acesso não permite consultar informações acadêmicas.</p>}
      {target?.academicAccess && (mode==="library"||mode==="progression") && <nav className="grade-tabs" aria-label="Minha graduação">
        {[["Evolução","progresso/"],["Currículo","progresso/?aba=curriculo"],["Técnicas e rotinas","biblioteca/"],["Histórico de graduações","progresso/?aba=historico"]].map(([name,suffix],i)=>
          <a key={name} href={`/portal/alunos/${studentId}/${suffix}`} aria-current={(mode==="library"?2:new URLSearchParams(location.search).get("aba")==="historico"?3:new URLSearchParams(location.search).get("aba")==="curriculo"?1:0)===i?"page":undefined}>{name}</a>)}
      </nav>}
      {target?.academicAccess && mode === "library" && <LibraryPage data={library} studentId={studentId} csrf={auth.csrf} onRefresh={async()=>{const [materials,routines]=await Promise.all([api<Omit<LibraryData,"routines">>(`training-library/${encodeURIComponent(studentId)}`),api<RoutineData>(`training-routines/${encodeURIComponent(studentId)}`)]);setLibrary({...materials,routines});}}/>}
      {target?.academicAccess && mode === "attendance" && academic && <AttendancePage academic={academic} attendance={attendance} />}
      {target?.academicAccess && mode === "schedule" && academic && <SchedulePage academic={academic} schedule={schedule} events={schoolEvents} studentId={activeStudentId} />}
      {target?.academicAccess && mode === "progression" && (new URLSearchParams(location.search).get("aba")==="curriculo"?<Curriculum key={studentId} student={studentId} csrf={auth.csrf}/>:<ProgressionPage progression={progression} student={studentId} csrf={auth.csrf} />)}
      {target?.academicAccess && mode === "achievements" && academic && <AchievementsPage data={achievements} academic={academic} />}
      {target?.academicAccess && mode === "events" && <SchoolEventsPage data={schoolEvents} studentId={studentId} csrf={auth.csrf} financialAccess={target.financialAccess} busy={busy} setBusy={setBusy} setMessage={setMessage} refresh={async()=>setSchoolEvents(await api<SchoolEvent[]>(`dependents/${encodeURIComponent(studentId)}/events`))} />}
      {target?.academicAccess && mode === "certificates" && <SchoolCertificatesPortalPage certificates={schoolCertificates} studentId={studentId} />}
      <p role="alert">{message}</p></section>);
  }

  return shell(<section className="portal-panel"><PortalHome data={data}/>
    {data.achievements?.canSuggest && data.selectedStudentId && <Experience key={data.selectedStudentId} student={data.selectedStudentId} csrf={csrfToken}/>}
    {dependents.some((item) => item.financialAccess) && <p><a className="button" href="/portal/financeiro/">Abrir financeiro autorizado</a></p>}
    <h2>Acessos escolares</h2>
    {dependents.length ? <div className="portal-grid">{dependents.map((item) => <article className="portal-card" key={item.id}>
      <h3>{item.preferredName || item.fullName}</h3>
      {dependents.length>1&&item.academicAccess&&<FamilySummary key={item.id} id={item.id}/>}
      <ul>{item.personalAccess && <li>Dados pessoais</li>}{item.academicAccess && <li>Informações acadêmicas</li>}{item.financialAccess && <li>Acesso financeiro autorizado</li>}{item.contractAccess && <li>Solicitações contratuais</li>}</ul>
      {(item.personalAccess || item.academicAccess || item.contractAccess) && <a className="button" href={`/portal/alunos/${encodeURIComponent(item.id)}/`}>Abrir acesso</a>}
      {item.academicAccess && <a className="button" href={`/portal/alunos/${encodeURIComponent(item.id)}/carteirinha/`}>Minha Carteirinha</a>}
      {item.academicAccess && <a className="button" href={`/portal/alunos/${encodeURIComponent(item.id)}/certificados/`}>Meus certificados</a>}
      {item.academicAccess && <a className="button" href={`/portal/alunos/${encodeURIComponent(item.id)}/biblioteca/`}>Minha biblioteca</a>}
    </article>)}</div> : <p>A escola ainda não vinculou um aluno a esta conta.</p>}
    <p role="alert">{message}</p>
  </section>);
}

type PortalShellProps = {
  mode: Mode;
  studentId: string;
  user: User;
  dependents: Dependent[];
  unread: number | null;
  onStudentChange: (id: string) => void;
  onLogout: () => void;
  busy: boolean;
  children: ReactNode;
};

const portalGroups = [
  { id: "home", label: "Início", icon: "home" },
  { id: "progression", label: "Graduação", icon: "progress" },
  { id: "schedule", label: "Agenda", icon: "calendar" },
] as const;

function PortalShell({ mode, studentId, user, dependents, onStudentChange, onLogout, busy, unread, children }: PortalShellProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const closeMenus = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      for (const menu of shellRef.current?.querySelectorAll<HTMLDetailsElement>("details[data-portal-menu][open]") ?? []) {
        const inside = event.target instanceof Node && menu.contains(event.target);
        if (event instanceof PointerEvent && inside) continue;
        menu.open = false;
        if (event instanceof KeyboardEvent && inside) menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeMenus);
    document.addEventListener("keydown", closeMenus);
    return () => {
      document.removeEventListener("pointerdown", closeMenus);
      document.removeEventListener("keydown", closeMenus);
    };
  }, []);
  const selected = dependents.find(item => item.id === studentId);
  const canSeeAcademic = Boolean(selected?.academicAccess);
  const hasFinancialAccess = dependents.some(item => item.financialAccess);
  const studentRoot = studentId ? `/portal/alunos/${encodeURIComponent(studentId)}` : "";
  const groupHrefs: Record<(typeof portalGroups)[number]["id"], string> = {
    home: "/portal/",
    progression: canSeeAcademic ? `${studentRoot}/progresso/` : "/portal/",
    schedule: canSeeAcademic ? `${studentRoot}/horarios/` : "/portal/",
  };
  const primaryLinks = portalGroups.filter(group => group.id === "home" || canSeeAcademic).map(group =>
    <a key={group.id} href={groupHrefs[group.id]} aria-current={mode === group.id || (mode==="library" && group.id==="progression") ? "page" : undefined}>
      <PortalIcon name={group.icon}/><span>{group.label}</span>
    </a>
  );
  if (!canSeeAcademic && hasFinancialAccess) {
    primaryLinks.push(<a key="financial" href="/portal/financeiro/" aria-current={mode === "financial" ? "page" : undefined}>
      <PortalIcon name="card"/><span>Financeiro</span>
    </a>);
  }
  const moreLinks = [
    ...(canSeeAcademic ? [
      { icon: "check", mode: "attendance", label: "Minha frequência", href: `${studentRoot}/frequencia/` },
      { icon: "card", mode: "card", label: "Minha Carteirinha", href: `${studentRoot}/carteirinha/` },
      { icon: "award", mode: "achievements", label: "Minhas Conquistas", href: `${studentRoot}/conquistas/` },
      { icon: "calendar", mode: "events", label: "Eventos", href: `${studentRoot}/eventos/` },
      { icon: "award", mode: "certificates", label: "Meus certificados", href: `${studentRoot}/certificados/` },
    ] : []),
    ...(selected && (selected.personalAccess || selected.academicAccess || selected.contractAccess) ? [{ icon: "user", mode: "profile", label: "Perfil do aluno", href: `${studentRoot}/` }] : []),
    ...(canSeeAcademic && hasFinancialAccess ? [{ icon: "card", mode: "financial", label: "Financeiro autorizado", href: "/portal/financeiro/" }] : []),
    { icon: "bell", mode: "notifications", label: "Notificações", href: "/portal/notifications/" },
    { icon: "user", mode: "profile", label: "Minha conta", href: "/portal/perfil/" },
  ];

  const additionalLinks = moreLinks.map(link => {
    const current = mode === link.mode && (mode !== "profile" || (location.pathname.startsWith("/portal/alunos/") === link.href.startsWith("/portal/alunos/")));
    return <a key={link.href} href={link.href} aria-current={current ? "page" : undefined}>
      <PortalIcon name={link.icon}/><span>{link.label}</span>
    </a>;
  });

  function renderMoreMenu() {
    return <details className="portal-more-mobile" data-portal-menu>
      <summary><PortalIcon name="more"/><span>Mais</span></summary>
      <div className="portal-more-links">{additionalLinks}</div>
    </details>;
  }

  return <div className="portal-app" ref={shellRef}>
    <a className="portal-skip-link" href="#portal-content">Pular para o conteúdo</a>
    <header className="portal-app-header">
      <a className="portal-app-brand" href="/portal/">
        <img className="portal-logo-dark" src="/branding/shen-zhen-tao-symbol-dark.webp" alt="" width="44" height="44"/>
        <img className="portal-logo-light" src="/branding/shen-zhen-tao-symbol-light.webp" alt="" width="44" height="44"/>
        <span><small>Portal do aluno</small><strong>Shen Zhen Tao</strong></span>
      </a>
      <div className="portal-app-controls">
        {dependents.length > 0 && <label className="portal-dependent-select"><span>Perfil</span>
          <select aria-label="Selecionar aluno ou dependente" value={studentId} onChange={event => onStudentChange(event.currentTarget.value)}>
            {dependents.map(item => <option key={item.id} value={item.id}>{item.preferredName || item.fullName}</option>)}
          </select>
        </label>}
        <NotificationBell count={unread}/>
        <PortalThemeToggle/>
        <details className="portal-account-menu" data-portal-menu>
          <summary aria-label="Minha conta"><span className="portal-avatar" aria-hidden="true">{user.name.trim().slice(0, 1).toLocaleUpperCase("pt-BR")}</span><span className="portal-account-name">{user.name}</span><span className="portal-chevron" aria-hidden="true"/></summary>
          <div><a href="/portal/perfil/">Minha conta</a><button type="button" disabled={busy} onClick={onLogout}>{busy ? "Saindo…" : "Sair"}</button></div>
        </details>
      </div>
    </header>

    <nav className="portal-desktop-nav" aria-label="Navegação do portal">
      {primaryLinks}
      <div className="portal-side-links">{additionalLinks}</div>
    </nav>

    <div className="portal-main" id="portal-content" tabIndex={-1}>{children}</div>

    <nav className="portal-mobile-nav" aria-label="Navegação principal do portal">
      {primaryLinks}
      {renderMoreMenu()}
    </nav>
  </div>;
}

function PortalThemeToggle() {
  const button = useRef<HTMLButtonElement>(null);
  function sync() {
    button.current?.setAttribute("aria-pressed", String(document.documentElement.dataset.portalTheme === "light"));
  }
  useEffect(sync, []);
  return <button ref={button} type="button" className="portal-theme-toggle" aria-label="Tema claro" aria-pressed="false" onClick={() => {
    const root = document.documentElement;
    const next = root.dataset.portalTheme === "light" ? "dark" : "light";
    root.dataset.portalTheme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "light" ? "#f5f3ef" : "#141414");
    try { window.localStorage.setItem("portal-theme", next); } catch { /* Apply the theme in this page. */ }
    sync();
  }}><span className="portal-logo-dark"><PortalIcon name="sun"/></span><span className="portal-logo-light"><PortalIcon name="moon"/></span></button>;
}

function PortalIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
    award: <><circle cx="12" cy="9" r="6"/><path d="m8 14-2 8 6-3 6 3-2-8"/></>,
    user: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></>,
    card: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></>,
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    training: <><path d="M4 6v12M2 8v8M20 6v12M22 8v8M4 12h16"/><path d="M8 9v6m8-6v6"/></>,
    progress: <><path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/><path d="M16 6h4v4"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3m-3 3h7"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    moon: <path d="M20.8 14.3A8.7 8.7 0 0 1 9.7 3.2 8.8 8.8 0 1 0 20.8 14.3Z"/>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] ?? paths.more}</svg>;
}

function GraduationBelt({ color }: { color: string | null }) {
  const backgroundColor = color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
  return <div aria-hidden="true" className="portal-belt" style={{ backgroundColor }}/>;
}

function JourneyOverview({ academic, schedule, studentId }: { academic: Academic; schedule: ScheduleData | null; studentId: string }) {
  const [selection, setSelection] = useState("");
  const active = academic.enrollments.filter(item => item.status === "active");
  const current = active.find(item => item.id === selection) ?? active[0];
  const grade = current?.graduation;
  const next = schedule?.nextClass;
  const root = `/portal/alunos/${encodeURIComponent(studentId)}`;
  const attendance = academic.attendance;
  return <div className="portal-overview-grid">
    <section className="portal-journey">
      <div className="portal-section-heading">
        <span className="eyebrow">Minha graduação</span>
        {active.length > 1 && <select aria-label="Modalidade da graduação" value={current.id} onChange={event => setSelection(event.target.value)}>
          {active.map(item => <option value={item.id} key={item.id}>{item.disciplineName}</option>)}
        </select>}
      </div>
      <h2>{grade?.name ?? (current ? "Graduação ainda não registrada" : "Sem matrícula ativa")}</h2>
      {current && <p>{current.disciplineName} · Desde {formatDate(current.startDate)}</p>}
      {grade && <GraduationBelt color={grade.color}/>}
      <a href={root + "/progresso/" + (current ? "?modalidade=" + encodeURIComponent(current.disciplineId) : "")}>Minha evolução →</a>
    </section>
    <a className="portal-overview-card portal-next" href={root + "/horarios/"}>
      <span className="eyebrow"><PortalIcon name="calendar"/> Próxima aula</span>
      <strong>{next ? formatDate(next.date) : schedule ? "Sem aula agendada" : "Agenda indisponível"}</strong>
      {next && <span>{next.disciplineName} · {next.startsAt}</span>}
      <span>Ver agenda →</span>
    </a>
    <a className="portal-overview-card" href={root + "/frequencia/"}>
      <span className="eyebrow"><PortalIcon name="check"/> Frequência neste mês</span>
      <strong>{attendance.monthlyPercentage === null ? "Sem registros" : formatPercentage(attendance.monthlyPercentage)}</strong>
      <span>{attendance.monthlyAttended} de {attendance.monthlyRecorded} chamadas · {attendance.attended} presenças no total</span>
    </a>
  </div>;
}

function StudyStart({student,user}:{student:string;user:string}){
  const base="/portal/alunos/"+student+"/";
  const [step,select]=useState(0);
  const [key,remember]=useState("");
  useEffect(()=>{
    let active=true;
    if(crypto.subtle)void crypto.subtle.digest("SHA-256",new TextEncoder().encode(user+"/"+student)).then(hash=>{
      if(!active)return;
      const preference="portal.welcome."+Array.from(new Uint8Array(hash)).join("-");
      remember(preference);
      try{select(Number(localStorage.getItem(preference)||0))}catch{/* Preferência apenas nesta tela. */}
    });
    return ()=>{active=false};
  },[student,user]);
  const [catalog,set]=useState<Catalog>();
  useEffect(()=>{let active=true;void api<Catalog>("training-library/"+student).then(data=>{if(active)set(data)}).catch(()=>{});return ()=>{active=false}},[student]);
  const recent=catalog?.study?.find(s=>s.visited);
  const lesson=catalog?.items.find(i=>i.id===recent?.id)??catalog?.items.find(i=>i.assets.some(a=>a.position>0))??catalog?.items[0];
  function move(n:number){select(n);try{if(key)localStorage.setItem(key,String(n))}catch{/* Navegação continua em memória. */}}
  const steps=[["Confira seus dados e as modalidades da matrícula","Meu perfil",base],["Confira os horários das suas aulas e os avisos da escola","Agenda",base+"horarios/"],["Siga as orientações do professor e explore os materiais da sua faixa","Currículo",base+"progresso/?aba=curriculo"]];
  return <section className="portal-home-section">
    {steps[step]&&<article className="portal-card"><small>Primeiros passos · {step+1} de 3</small><h2>{steps[step][0]}</h2>
      <div className="training-levels"><a href={steps[step][2]}>{steps[step][1]} ↗</a><button onClick={()=>move(step+1)}>{step===2?"Concluir":"Continuar"}</button>{step<2&&<button onClick={()=>move(3)}>Dispensar</button>}</div></article>}
    {lesson&&<div className="portal-section-heading"><a href={base+"biblioteca/?material="+lesson.id}>{recent||lesson.assets.some(a=>a.position)?"Continuar":"Estudar"} · {lesson.title} →</a><a href={base+"progresso/?aba=curriculo"}>Currículo</a></div>}
  </section>
}

function FamilySummary({id}:{id:string}){
  const [open,setOpen]=useState(false);
  const [summary,show]=useState<string[]>();
  useEffect(()=>{
    if(!open)return;
    const request=new AbortController();
    const base="dependents/"+encodeURIComponent(id)+"/";
    const options={signal:request.signal};
    Promise.all([api<Academic>(base+"academic",options),api<ScheduleData>(base+"schedule",options)]).then(([data,schedule])=>{
      const next=schedule.nextClass;
      if(!request.signal.aborted)show([
        ...data.enrollments.filter(e=>e.status==="active").map(e=>e.graduation?.name??"Graduação ainda não registrada"),
        data.attendance.monthlyRecorded?`${data.attendance.monthlyAttended} de ${data.attendance.monthlyRecorded} chamadas no mês`:"Sem chamadas neste mês",
        next?`${formatDate(next.date)} · ${next.disciplineName} · ${next.startsAt}`:"Sem aula agendada"
      ]);
    }).catch(()=>{if(!request.signal.aborted)show(["Resumo indisponível. Confira o vínculo e tente novamente."])});
    return ()=>request.abort();
  },[id,open]);
  return <details onToggle={e=>{show(undefined);setOpen(e.currentTarget.open)}}><summary>Resumo acadêmico</summary>
    <div role="status">{summary?summary.map((v,i)=><p key={i}>{v}</p>):"Consultando agenda e frequência…"}</div>
    <a href={`/portal/alunos/${id}/eventos/`}>Eventos</a>
  </details>
}
function ScheduleChanges({schedule}:{schedule:ScheduleData|null}){
  if(!schedule?.changes?.length)return null;
  return <details className="portal-card" open><summary>Alterações nas suas aulas · {schedule.changes.length}</summary>
    {schedule.changes.map((s,i)=><p key={i}><strong>{s.status==="cancelled"?"Cancelada":"Remarcada"}</strong> · {s.className} · {formatDate(s.date)} às {s.startsAt}</p>)}
  </details>;
}
function PortalHome({ data }: { data: Screen }) {
  const { auth: {user}, dependents, selectedStudentId: studentId, academic, schedule, achievements, events } = data;
  const selected = dependents.find(item => item.id === studentId);
  const tuition=selected?.financialAccess?data.financial?.charges.filter(c=>c.studentId===selected.id&&c.kind==="recurring"&&!c.cancelledAt)
    .map(c=>({...c,balance:BigInt(c.originalCents)-BigInt(c.discountCents)-BigInt(c.paidCents)}))
    .filter(c=>c.balance>0n).sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0]:undefined;
  const notifications = data.inbox?.items.slice(0,3) ?? [];
  const upcoming = events?.filter(item => item.state === "published" && Date.parse(item.endsAt) > Date.now())
    .sort((a,b) => a.startsAt.localeCompare(b.startsAt)).slice(0,3);
  return <>
    {achievements?.birthday && <p role="status">Feliz aniversário! A equipe da escola deseja um ótimo novo ciclo.</p>}
    {tuition&&<a className="portal-card" href="/portal/financeiro/">Mensalidade em aberto · {formatCents(String(tuition.balance))} · vencimento em {formatDate(tuition.dueDate)}</a>}
    <div className="portal-welcome">
      <div><p className="eyebrow">{dependents.length>1?"Acompanhamento familiar":"Minha jornada"}</p><h1>{selected?.academicAccess ? "Bom treino" : "Olá"}, {user.name.split(/\s+/)[0]}</h1></div>
      {selected?.academicAccess && <div className="portal-selected-summary"><small>Perfil selecionado</small>
        <a href={`/portal/alunos/${encodeURIComponent(studentId)}/`}>{selected.preferredName || selected.fullName} ↗</a>
      </div>}
    </div>
    {selected?.academicAccess ? <>
      <ScheduleChanges schedule={schedule}/>
      {academic && <>
        <JourneyOverview key={studentId} academic={academic} schedule={schedule} studentId={studentId}/>
        <section className="portal-home-section"><div className="portal-section-heading"><h2>Suas modalidades</h2><a href={`/portal/alunos/${encodeURIComponent(studentId)}/progresso/`}>Ver evolução</a></div>
          {academic.enrollments.length ? <div className="portal-modality-list">{academic.enrollments.map(item => <article className="portal-modality-card" key={item.id}>
            <div className="portal-modality-top">
              {/krav|bukan|shen.?zhen|kung.?fu/i.test(item.disciplineName) && (/krav|bukan/i.test(item.disciplineName)
                ? <img alt="" width="42" height="42" src="/branding/krav-maga-bukan-vertical.webp"/>
                : <><img className="portal-logo-dark" alt="" width="42" height="42" src="/branding/shen-zhen-tao-symbol-dark.webp"/>
                    <img className="portal-logo-light" alt="" width="42" height="42" src="/branding/shen-zhen-tao-symbol-light.webp"/></>)}
              <div><span className={`portal-status portal-status-${item.status}`}>{item.status === "active" ? "Matrícula ativa" : item.status === "suspended" ? "Suspensa" : "Encerrada"}</span><h3>{item.disciplineName}</h3></div></div>
            <p><span>Graduação atual</span><strong>{item.graduation?.name ?? "Ainda não registrada"}</strong></p>
            <p><span>Início</span><strong>{formatDate(item.startDate)}</strong></p>
          </article>)}</div> : <p className="portal-empty" role="status">A escola ainda não cadastrou matrículas para exibir.</p>}
        </section>
        <StudyStart key={studentId} user={user.id} student={studentId}/><div className="portal-home-columns">
          <section className="portal-home-section"><div className="portal-section-heading"><h2>Conquistas recentes</h2><a href={`/portal/alunos/${encodeURIComponent(studentId)}/conquistas/`}>Ver todas</a></div>
            {achievements ? achievements.awards.length ? <ul className="portal-home-list">{achievements.awards.slice(0, 3).map(item => <li key={item.id}><span aria-hidden="true">{achievementSymbols[item.definition.icon] ?? "✦"}</span><div><strong>{item.definition.name}</strong><small>{formatDate(item.awardedOn)}</small></div></li>)}</ul> : <p className="portal-empty">Ainda não há conquistas registradas.</p> : null}
          </section>
          <section className="portal-home-section"><div className="portal-section-heading"><h2>Avisos recentes</h2><a href="/portal/notifications/">Ver notificações</a></div>
            {notifications.length ? <ul className="portal-home-list">{notifications.map(item => <li key={item.id}><span aria-hidden="true">•</span><div><strong>{item.title}</strong><small>{item.studentName} · {new Date(item.createdAt).toLocaleDateString("pt-BR")}</small><a href={item.href}>{item.message}</a></div></li>)}</ul> : <p className="portal-empty" role="status">Não há avisos recentes para este perfil.</p>}
          </section>
        </div>
        <section className="portal-home-section"><div className="portal-section-heading"><h2>Próximos eventos</h2><a href={`/portal/alunos/${encodeURIComponent(studentId)}/eventos/`}>Ver eventos</a></div>
          {upcoming?.length ? <ul className="portal-home-list">{upcoming.map(item => <li key={item.id}>
            <span><PortalIcon name="calendar"/></span><div><strong>{item.name}</strong><small>{new Date(item.startsAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small></div>
          </li>)}</ul> : <p className="portal-empty">{events ? "Nenhum evento próximo publicado." : "Consulte a agenda de eventos."}</p>}
        </section>
        <section className="portal-home-section"><div className="portal-section-heading"><h2>Acesso rápido</h2></div><div className="portal-quick-links">
          <a href={`/portal/alunos/${encodeURIComponent(studentId)}/biblioteca/`}><PortalIcon name="training"/><span>Biblioteca de treinos</span></a><a href={`/portal/alunos/${studentId}/biblioteca/?lista=documentos`}><PortalIcon name="training"/><span>Documentos e orientações</span></a>
          <a href={`/portal/alunos/${encodeURIComponent(studentId)}/carteirinha/`}><PortalIcon name="progress"/><span>Carteirinha digital</span></a>
          {selected.financialAccess&&<a href="/portal/financeiro/"><PortalIcon name="card"/><span>Financeiro da família</span></a>}<a href={`/portal/alunos/${encodeURIComponent(studentId)}/frequencia/`}><PortalIcon name="calendar"/><span>Histórico de frequência</span></a>
        </div></section>
      </>}
    </> : selected?.financialAccess ? <div className="portal-card"><h2>Financeiro da família</h2><p>Consulte planos, cobranças e pagamentos dos dependentes autorizados.</p></div> : <div className="portal-card portal-empty" role="status">{selected ? "Este perfil não tem acesso acadêmico habilitado." : "A escola ainda não vinculou um aluno a esta conta."} Se precisar de ajuda, fale com a secretaria.</div>}
  </>;
}


function ContractRequests({ studentId, csrf, initial }: { studentId: string; csrf: string; initial: ContractOverview }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `dependents/${encodeURIComponent(studentId)}/contract`;
  const refresh = () => api<ContractOverview>(path).then(setData);
  const pending = data.requests.find((request) => request.status === "pending");
  return <section className="portal-card"><h2>Plano e solicitações</h2>
      {data.contracts.length ? data.contracts.map((contract, index) => <div key={`${contract.planName}:${contract.startsOn}:${index}`}><h3>{contract.planName}</h3><p>Vigência: {formatDate(contract.startsOn)}{contract.endsOn ? ` até ${formatDate(contract.endsOn)}` : ""}</p>{contract.modalities.map((modality) => <div key={modality.disciplineId}><strong>{modality.name}: {modality.weeklyLessons} aula(s) por semana</strong><ul>{modality.slots.map((slot, slotIndex) => <li key={`${slot.weekday}:${slot.startsAt}:${slotIndex}`}>{slot.className} · {weekdayName(slot.weekday)} {slot.startsAt}–{slot.endsAt}</li>)}</ul></div>)}</div>) : <p>Não há contrato vigente registrado.</p>}
      {pending ? <div><p>Solicitação pendente: {pending.description}</p><button className="button" disabled={busy} onClick={() => { setBusy(true); setMessage(""); void api(`${path}/requests/${encodeURIComponent(pending.id)}/cancel`, { method: "POST", headers: { "X-CSRF-Token": csrf } }).then(refresh).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Não foi possível cancelar.")).finally(() => setBusy(false)); }}>Cancelar solicitação</button></div> : <form onSubmit={(event) => { event.preventDefault(); const values = new FormData(event.currentTarget); setBusy(true); setMessage(""); void api(`${path}/requests`, { method: "POST", headers: { "X-CSRF-Token": csrf }, body: JSON.stringify({ type: values.get("type"), description: values.get("description") }) }).then(refresh).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Não foi possível solicitar.")).finally(() => setBusy(false)); }}>
        <label>O que deseja alterar?<select name="type"><option value="plan">Plano</option><option value="modalities">Modalidades</option><option value="schedule">Dias e horários</option></select></label>
        <label>Descreva a mudança<textarea name="description" required maxLength={2000}/></label><button className="button" disabled={busy}>Enviar para análise</button>
      </form>}
      {data.requests.filter((request) => request.status !== "pending").length > 0 && <ul>{data.requests.filter((request) => request.status !== "pending").map((request) => <li key={request.id}>{request.description} · {({ approved: "Aprovada", rejected: "Rejeitada", canceled: "Cancelada" } as Record<string, string>)[request.status] ?? request.status}</li>)}</ul>}
    {message && <p role="alert">{message}</p>}
  </section>;
}

function formatDate(value: string) { return value.split("-").reverse().join("/"); }

type PortalNotification = { id:string; studentId:string; studentName:string; category:string; title:string; message:string; href:string; createdAt:string; readAt:string|null };
function NotificationBell({count}: {count: number | null}) {
  return <a className="portal-notification-link" href="/portal/notifications/" aria-label={count===null?"Notificações":`Notificações, ${count} não lidas`}>
    <PortalIcon name="bell"/><span>Notificações</span>{count !== null && count > 0 && <span className="portal-notification-count">{count > 99 ? "99+" : count}</span>}
  </a>;
}
function NotificationCenter({csrf, initial}:{csrf:string; initial:PortalNotification[]}) {
  const [items,setItems] = useState(initial);
  const [unreadOnly,setUnreadOnly] = useState(false);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function load(filter = unreadOnly) {
    const result = await api<Inbox>(filter ? "notifications?unread=true" : "notifications");
    setItems(result.items);
  }
  async function toggleFilter() {
    setBusy(true);
    setMessage("");
    try {
      await load(!unreadOnly);
      setUnreadOnly(!unreadOnly);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível filtrar os avisos.");
    } finally { setBusy(false); }
  }
  async function mark(id:string){setBusy(true);setMessage("");try{await api(`notifications/read/${encodeURIComponent(id)}`,{method:"POST",headers:{"X-CSRF-Token":csrf}});await load();}catch(error){setMessage(error instanceof Error?error.message:"Não foi possível marcar como lida.");}finally{setBusy(false);}}
  async function markAll(){setBusy(true);setMessage("");try{await api("notifications/read-all",{method:"POST",headers:{"X-CSRF-Token":csrf}});await load();}catch(error){setMessage(error instanceof Error?error.message:"Não foi possível marcar todas como lidas.");}finally{setBusy(false);}}
  return <><div className="portal-toolbar portal-inbox-tools">
    <button type="button" role="switch" aria-checked={unreadOnly} className="portal-unread" disabled={busy} onClick={toggleFilter}>
      <span aria-hidden="true"/>Somente não lidas
    </button><button className="button" disabled={busy||!items.some(item=>!item.readAt)} onClick={()=>void markAll()}>Marcar todas como lidas</button></div>
    {items.length ? <ul className="portal-record-list portal-inbox-list">
      {items.map(item => <li className="portal-card" key={item.id}>
        <div>
          <strong>{item.title}</strong>
          <p>{item.message}</p>
          <small>{item.studentName} · {new Date(item.createdAt).toLocaleString("pt-BR")}</small>
        </div>
        <div className="portal-inbox-actions">
          <a href={item.href}>Abrir informação ↗</a>
          {item.readAt ? <span><PortalIcon name="check"/> Lida</span> :
            <button type="button" disabled={busy} onClick={() => void mark(item.id)}>
              Marcar como lida
            </button>}
        </div>
      </li>)}
    </ul> : <p role="status">Não há notificações neste filtro.</p>}
    {message&&<p role="alert">{message}</p>}</>;
}

function formatCents(value: string) {
  const cents = BigInt(value), units = cents / 100n, remainder = String(cents % 100n).padStart(2, "0");
  return `R$ ${new Intl.NumberFormat("pt-BR").format(units)},${remainder}`;
}
function paymentMethod(value: string) { return ({ cash: "Dinheiro", pix: "Pix", debit_card: "Débito", credit_card: "Crédito", bank_transfer: "Transferência", other: "Outro" } as Record<string, string>)[value] ?? value; }

function FinancialDashboard({ data }: { data: FinancialData }) {
  const [studentFilter, setStudentFilter] = useState("");
  const scopedCharges = data.charges.filter((item) => !studentFilter || item.studentId === studentFilter);
  const scopedContracts = data.contracts.filter((item) => !studentFilter || item.studentId === studentFilter);
  const scopedPurchases = data.purchases.filter((item) => !studentFilter || item.studentId === studentFilter);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const charges = scopedCharges.map((charge) => ({ ...charge, balance: BigInt(charge.originalCents) - BigInt(charge.discountCents) - BigInt(charge.paidCents) }))
    .filter((charge) => !charge.cancelledAt).sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const outstanding = charges.filter((charge) => charge.balance > 0n);
  const overdue = outstanding.filter((charge) => charge.dueDate < today);
  const upcoming = outstanding.filter((charge) => charge.dueDate >= today);
  return <>
    <label>Exibir financeiro de<select value={studentFilter} onChange={(event) => setStudentFilter(event.target.value)}><option value="">Todos os dependentes autorizados</option>{data.students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>
    <h2>Resumo</h2><div className="portal-grid portal-summary">
      <article className="portal-card"><span className="eyebrow">Em aberto</span><strong>{formatCents(String(outstanding.reduce((sum, item) => sum + item.balance, 0n)))}</strong><p>{outstanding.length} cobrança(s)</p></article>
      <article className="portal-card"><span className="eyebrow">Em atraso</span><strong>{formatCents(String(overdue.reduce((sum, item) => sum + item.balance, 0n)))}</strong><p>{overdue.length} cobrança(s)</p></article>
      <article className="portal-card"><span className="eyebrow">A vencer</span><strong>{formatCents(String(upcoming.reduce((sum, item) => sum + item.balance, 0n)))}</strong><p>{upcoming.length} cobrança(s)</p></article>
      <article className="portal-card"><span className="eyebrow">Pessoas vinculadas</span><strong>{data.students.length}</strong><p>Com autorização financeira</p></article>
    </div>
    <h2>Planos e valores acordados</h2>{scopedContracts.length ? <div className="portal-grid">{scopedContracts.map((plan) => <article className="portal-card" key={plan.id}>
      <h3>{plan.planName} · {plan.studentName}</h3><p><strong>{formatCents(plan.agreedCents)}</strong> a cada {plan.intervalMonths} mês(es)</p>
      <p>Vigência: {formatDate(plan.startsOn)}{plan.endsOn ? ` até ${formatDate(plan.endsOn)}` : " · em andamento"} · vencimento dia {plan.dueDay}</p>
      <ul>{plan.modalities.map((item) => <li key={item.name}>{item.name}: {item.weeklyLessons} aula(s) por semana</li>)}</ul>
    </article>)}</div> : <p className="portal-empty">Nenhum acordo financeiro registrado.</p>}
    <h2>Cobranças e pagamentos</h2>{charges.length ? <ul className="portal-record-list">{charges.map((charge) => <li className="portal-card" key={charge.id}>
      <strong>{charge.description} · {charge.studentName}</strong><span>Vencimento: {formatDate(charge.dueDate)}{charge.periodStart ? ` · período ${formatDate(charge.periodStart)}` : ""}</span>
      <span>Valor: {formatCents(charge.originalCents)}{BigInt(charge.discountCents) ? ` · desconto ${formatCents(charge.discountCents)}${charge.discountSource === "family" && charge.discountSnapshot ? ` · Desconto família: ${charge.discountSnapshot.familyGroupName ?? "grupo registrado"}${charge.discountSnapshot.discountPercent ? ` · ${charge.discountSnapshot.discountPercent}%` : ""}` : charge.discountReason ? ` (${charge.discountReason})` : ""}` : ""}</span>
      <span>Pago: {formatCents(charge.paidCents)} · saldo: {formatCents(String(charge.balance))} · {charge.balance === 0n ? "Quitada" : charge.dueDate < today ? "Em atraso" : "Em aberto"}</span>
      {charge.payments.length > 0 && <ul>{charge.payments.map((payment, index) => <li key={`${payment.paymentDate}:${index}`}>{payment.reversedAt ? "Estornado" : "Pagamento"}: {formatCents(payment.amountCents)} em {formatDate(payment.paymentDate)} · {paymentMethod(payment.method)}{payment.reversalReason ? ` · motivo: ${payment.reversalReason}` : ""}</li>)}</ul>}
    </li>)}</ul> : <p className="portal-empty">Nenhuma cobrança registrada.</p>}
    <h2>Compras registradas</h2>{scopedPurchases.length ? <ul className="portal-record-list">{scopedPurchases.map((sale) => <li className="portal-card" key={sale.id}>
      <strong>{sale.studentName} · {formatCents(sale.amountCents)}</strong><span>{new Date(sale.purchasedAt).toLocaleDateString("pt-BR")}{sale.reversed ? " · Venda estornada" : sale.orderStatus ? ` · Pedido: ${sale.orderStatus === "ready" ? "Pronto para retirada" : sale.orderStatus === "completed" ? "Retirado/concluído" : sale.orderStatus}` : " · Venda direta"}</span>
      <ul>{sale.items.map((item, index) => <li key={`${item.name}:${index}`}>{item.name} × {item.quantity} · {formatCents(item.unitCents)} cada</li>)}</ul>
    </li>)}</ul> : <p className="portal-empty">Nenhuma compra ou reserva vinculada.</p>}
  </>;
}

function formatPercentage(value: number) { return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value)}%`; }
function formatDuration(months: number) {
  if (months < 1) return "menos de um mês";
  const years = Math.floor(months / 12), remaining = months % 12;
  return [years ? `${years} ${years === 1 ? "ano" : "anos"}` : "", remaining ? `${remaining} ${remaining === 1 ? "mês" : "meses"}` : ""].filter(Boolean).join(" e ");
}
function weekdayName(day: number) { return ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"][day] ?? ""; }
function attendanceLabel(status: string) {
  return status === "present" ? "Presente" : status === "late" ? "Presente com atraso" : status === "absent" ? "Falta" : "Justificada";
}
function eventTypeLabel(eventType: string) {
  return eventType === "initial" ? "Graduação inicial" : eventType === "correction" ? "Correção registrada" : "Promoção";
}

function LibraryPage({data,studentId,csrf,onRefresh}:{data:LibraryData|null;studentId:string;csrf:string;onRefresh:()=>Promise<void>}) {
  const [routineMessage,setRoutineMessage]=useState(""),[busy,setBusy]=useState(false);
  async function start(routine:TrainingRoutine,disciplineId:string){setBusy(true);setRoutineMessage("");try{await api(`training-routines/${encodeURIComponent(studentId)}/sessions`,{method:"POST",headers:{"X-CSRF-Token":csrf},body:JSON.stringify({routineId:routine.id,disciplineId})});await onRefresh();}catch(error){setRoutineMessage(error instanceof Error?error.message:"Não foi possível iniciar a rotina.");}finally{setBusy(false);}}
  async function complete(session:TrainingSession,exerciseId:string){setBusy(true);setRoutineMessage("");try{await api(`training-routines/${encodeURIComponent(studentId)}/sessions/${encodeURIComponent(session.id)}/exercises/${encodeURIComponent(exerciseId)}/complete`,{method:"POST",headers:{"X-CSRF-Token":csrf}});await onRefresh();}catch(error){setRoutineMessage(error instanceof Error?error.message:"Não foi possível registrar o exercício.");}finally{setBusy(false);}}
  async function finish(session:TrainingSession){setBusy(true);setRoutineMessage("");try{await api(`training-routines/${encodeURIComponent(studentId)}/sessions/${encodeURIComponent(session.id)}/finish`,{method:"POST",headers:{"X-CSRF-Token":csrf}});await onRefresh();}catch(error){setRoutineMessage(error instanceof Error?error.message:"Não foi possível concluir a rotina.");}finally{setBusy(false);}}
  if (!data) return <p role="alert">Não foi possível carregar os treinos. Confira a conexão e tente novamente.</p>;
  if (!data.available) return <p className="portal-empty" role="status">A biblioteca ainda não está disponível para este perfil.</p>;
  return <>{data.routines.canRecord&&<Referral key={studentId} student={studentId} csrf={csrf}/>}<TrainingShelf data={data} student={studentId} csrf={csrf} canRecord={data.routines.canRecord} finance={data.restriction?.financialLink}
    markdown={source=><LibraryMarkdown source={source}/>} routineStudy={data.routines.study} routines={(discipline,level,search,include,favorite,visit)=>{
      const wanted=new URLSearchParams(location.search).get("rotina");
      const routines=data.routines.routines.filter(r=>include(r.id)&&(!wanted||wanted===r.id)&&r.targets.some(t=>t.disciplineId===discipline&&(!level||t.graduationId===level))
        && (r.title+" "+r.description).toLocaleLowerCase("pt-BR").includes(search));
      if(!routines.length)return null;
      const sessions=data.routines.sessions.filter(s=>s.disciplineId===discipline&&routines.some(r=>r.id===s.routineId));
      return <><h2>Rotinas de treino</h2>
  <div className="portal-grid">{routines.map(routine=><article className="portal-card" key={routine.id}><h3>{routine.title}</h3>{favorite(routine.id)}{routine.description&&<p>{routine.description}</p>}<p>{routine.estimatedMinutes?`Duração estimada: ${routine.estimatedMinutes} minutos · `:""}{routine.weeklyFrequency?`Prática recomendada: ${routine.weeklyFrequency} vez(es) por semana`:"Frequência não definida"}</p>
    {routine.targets.filter(t=>t.disciplineId===discipline).map(target=><p key={`${target.disciplineId}:${target.graduationId}:${target.classId}`}>{target.disciplineName} · {target.graduationName}{target.className?` · ${target.className}`:""}</p>)}
    <details onToggle={e=>{if(e.currentTarget.open)visit(routine.id)}}><summary>Consultar exercícios</summary><ol>{routine.exercises.map(exercise=><li key={exercise.id}><strong>{exercise.name}</strong><p>{exercise.instructions}</p><p>{exercise.sets?`${exercise.sets} série(s) · `:""}{exercise.repetitions?`${exercise.repetitions} repetição(ões) · `:""}{exercise.durationSeconds?`${exercise.durationSeconds} s · `:""}{exercise.restSeconds!==null?`${exercise.restSeconds} s de descanso · `:""}<strong>{supervisionLabel(exercise.supervision)}</strong></p>{exercise.material&&<p><a href={`/portal/alunos/${studentId}/biblioteca/?material=${exercise.material.id}`}>Abrir {exercise.material.title}</a></p>}</li>)}</ol></details>
    {data.routines.canRecord?Array.from(new Map(routine.targets.filter(t=>t.disciplineId===discipline).map(target=>[target.disciplineId,target])).values()).map(target=><button key={target.disciplineId} className="button" disabled={busy||sessions.some(session=>session.routineId===routine.id&&session.disciplineId===target.disciplineId&&!session.completedAt)} onClick={()=>void start(routine,target.disciplineId)}>Iniciar · {target.disciplineName}</button>):<p>Responsável autorizado: visualização somente leitura. O aluno registra a própria prática.</p>}
  </article>)}</div>
  {sessions.length>0&&<><h2>Meu histórico de prática</h2><div className="portal-grid">{sessions.map(session=><article className="portal-card" key={session.id}><h3>{session.routineSnapshot.title}</h3><p>{session.completedAt?`Concluída em ${new Date(session.completedAt).toLocaleString("pt-BR")}`:`Iniciada em ${new Date(session.startedAt).toLocaleString("pt-BR")}`} · {session.exerciseRows.filter(row=>row.completedAt).length}/{session.exerciseRows.length} exercícios</p><ol>{session.exerciseRows.map(row=><li key={row.exerciseId}><strong>{row.exerciseSnapshot.name}</strong> · {row.completedAt?"Concluído":"Pendente"}<p>{row.exerciseSnapshot.instructions}</p><p>{supervisionLabel(row.exerciseSnapshot.supervision)}{row.exerciseSnapshot.supervision==="instructor"?" · requer acompanhamento de instrutor; não equivale a verificação do instrutor":""}</p>{row.material?<p>Material autorizado: {row.material.title}</p>:row.exerciseSnapshot.referencedMaterialId?<p>Material indisponível para o acesso atual.</p>:null}{data.routines.canRecord&&!session.completedAt&&<button type="button" disabled={busy||Boolean(row.completedAt)} onClick={()=>void complete(session,row.exerciseId)}>Marcar exercício como concluído</button>}</li>)}</ol>{data.routines.canRecord&&!session.completedAt&&session.exerciseRows.length>0&&session.exerciseRows.every(row=>Boolean(row.completedAt))&&<button className="button" disabled={busy} onClick={()=>void finish(session)}>Concluir rotina</button>}</article>)}</div></>}
  {data.routines.counts.length>0&&<p className="portal-empty">Sessões concluídas por modalidade: {data.routines.counts.map(count=>{const name=data.routines.routines.flatMap(routine=>routine.targets).find(target=>target.disciplineId===count.disciplineId)?.disciplineName??"Modalidade vinculada";return `${name}: ${count.completedCount}`;}).join(" · ")}</p>}
  <p className="portal-empty">As conclusões são autodeclaradas. Não registram presença, avaliação de instrutor nem elegibilidade automática para graduação.</p>{routineMessage&&<p role="alert">{routineMessage}</p>}</>;
    }}/></>;
}

function supervisionLabel(value:RoutineExercise["supervision"]){return ({independent:"Prática independente",guardian:"Com supervisão de responsável",instructor:"Com supervisão de instrutor",theoretical:"Estudo teórico"} as const)[value];}

function LibraryMarkdown({source}:{source:string}) {
  const lines=source.split(/\r?\n/), blocks:React.ReactNode[]=[];
  for(let index=0;index<lines.length;){
    const line=lines[index];
    if(!line.trim()){index++;continue;}
    const heading=line.match(/^(#{1,3})\s+(.+)$/);
    if(heading){const level=heading[1].length, content=inlineMarkdown(heading[2]);blocks.push(level===1?<h3 key={index}>{content}</h3>:level===2?<h4 key={index}>{content}</h4>:<h5 key={index}>{content}</h5>);index++;continue;}
    if(/^\s*[-*+]\s+/.test(line)){
      const items:string[]=[];while(index<lines.length&&/^\s*[-*+]\s+/.test(lines[index]))items.push(lines[index++].replace(/^\s*[-*+]\s+/,""));
      blocks.push(<ul key={index}>{items.map((item,itemIndex)=><li key={itemIndex}>{inlineMarkdown(item)}</li>)}</ul>);continue;
    }
    if(/^\s*\d+\.\s+/.test(line)){
      const items:string[]=[];while(index<lines.length&&/^\s*\d+\.\s+/.test(lines[index]))items.push(lines[index++].replace(/^\s*\d+\.\s+/,""));
      blocks.push(<ol key={index}>{items.map((item,itemIndex)=><li key={itemIndex}>{inlineMarkdown(item)}</li>)}</ol>);continue;
    }
    const paragraph=[line.trim()];index++;
    while(index<lines.length&&lines[index].trim()&&!/^(#{1,3})\s+/.test(lines[index])&&!/^\s*[-*+]\s+/.test(lines[index])&&!/^\s*\d+\.\s+/.test(lines[index]))paragraph.push(lines[index++].trim());
    blocks.push(<p key={index}>{inlineMarkdown(paragraph.join(" "))}</p>);
  }
  return <>{blocks}</>;
}

function inlineMarkdown(source:string):React.ReactNode[]{
  const pattern=/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g, result:React.ReactNode[]=[];let cursor=0,match:RegExpExecArray|null;
  while((match=pattern.exec(source))){if(match.index>cursor)result.push(source.slice(cursor,match.index));const token=match[0],content=token.slice(token.startsWith("**")?2:1,token.startsWith("**")?-2:-1);result.push(token.startsWith("**")?<strong key={match.index}>{content}</strong>:token.startsWith("`")?<code key={match.index}>{content}</code>:<em key={match.index}>{content}</em>);cursor=pattern.lastIndex;}
  if(cursor<source.length)result.push(source.slice(cursor));return result;
}

function AcademicDashboard({ academic }: { academic: Academic }) {
  const assignedClasses = [...new Map(academic.classes.map((item) => [item.classId, item])).values()];
  return <>
    <div className="portal-grid portal-summary">
      <article className="portal-card"><span className="eyebrow">Aulas frequentadas</span><strong>{academic.attendance.attended}</strong><p>Presenças registradas, incluindo atrasos.</p></article>
      <article className="portal-card"><span className="eyebrow">Chamadas contabilizadas</span><strong>{academic.attendance.recorded}</strong><p>Presenças, atrasos e faltas registradas.</p></article>
      <article className="portal-card"><span className="eyebrow">Frequência neste mês</span><strong>{academic.attendance.monthlyPercentage === null ? "Sem registros" : formatPercentage(academic.attendance.monthlyPercentage)}</strong>
        <p>{academic.attendance.monthlyRecorded} chamadas registradas no mês atual.</p></article>
      <article className="portal-card"><span className="eyebrow">Modalidades ativas</span><strong>{academic.enrollments.filter((item) => item.status === "active").length}</strong>
        <p>Conforme as matrículas cadastradas pela escola.</p></article>
    </div>
    <h2>Minhas modalidades</h2>
    {academic.enrollments.length ? <div className="portal-grid">{academic.enrollments.map((enrollment) => <article className="portal-card" key={enrollment.id}>
      <h3>{enrollment.disciplineName}</h3>
      <p><strong>{enrollment.status === "active" ? "Matrícula ativa" : enrollment.status === "suspended" ? "Matrícula suspensa" : "Matrícula encerrada"}</strong></p>
      <p>Início: {formatDate(enrollment.startDate)} · {formatDuration(enrollment.practiceMonths)} de prática</p>
      <p>Graduação atual: <strong>{enrollment.graduation?.name ?? "Ainda não registrada"}</strong></p>
      {enrollment.graduation && <p>Registro em {formatDate(enrollment.graduation.date)}</p>}
      <p>Presenças registradas: {enrollment.attendance.attended} · frequência neste mês: {enrollment.attendance.monthlyPercentage === null ? "sem registros" : formatPercentage(enrollment.attendance.monthlyPercentage)}</p>
      {enrollment.agreements.map((contract,index)=><div key={`${contract.planName}:${contract.startsOn}:${index}`}><p><strong>Plano contratado:</strong> {contract.planName} · vigência {formatDate(contract.startsOn)}{contract.endsOn?` a ${formatDate(contract.endsOn)}`:" em andamento"}</p>{contract.modalities.map(modality=><p key={modality.disciplineId}>{modality.name}: {modality.weeklyLessons} aula(s) por semana{modality.slots.length?` · ${modality.slots.map(slot=>`${slot.className}, ${weekdayName(slot.weekday)} ${slot.startsAt}–${slot.endsAt}`).join('; ')}`:""}</p>)}</div>)}
      {!enrollment.agreements.length&&<p>Contrato comercial não disponível para esta matrícula legada.</p>}
    </article>)}</div> : <p className="portal-empty" role="status">A escola ainda não cadastrou matrículas para exibir.</p>}
    <h2>Turmas vinculadas</h2>
    {assignedClasses.length ? <ul className="portal-record-list">{assignedClasses.map((item) => <li className="portal-card" key={item.classId}>
      <span>{item.disciplineName} · {item.className}</span><span>{academic.classes.filter((session) => session.classId === item.classId && session.weekday !== null).map((session) => `${weekdayName(session.weekday!)} · ${session.startsAt}–${session.endsAt}`).join(" · ") || "Horário semanal não informado"}</span>
    </li>)}</ul> : <p className="portal-empty" role="status">A escola ainda não vinculou turmas ativas a estas matrículas.</p>}
    <h2>Próxima aula</h2>
    {academic.nextClass ? <article className="portal-card">
      <h3>{academic.nextClass.disciplineName} · {academic.nextClass.className}</h3>
      <p>{formatDate(academic.nextClass.date)} às {academic.nextClass.startsAt}–{academic.nextClass.endsAt}</p>
      {academic.nextClass.location && <p>{academic.nextClass.location}</p>}
    </article> : <p className="portal-empty" role="status">Não há próxima aula agendada para as turmas vinculadas.</p>}
  </>;
}

function AttendancePage({ academic, attendance }: { academic: Academic; attendance: AttendanceData | null }) {
  const [disciplineId, setDisciplineId] = useState("");
  const items = attendance?.items.filter((item) => !disciplineId || item.disciplineId === disciplineId) ?? [];
  const selectedSummary = disciplineId ? academic.enrollments.find((item) => item.disciplineId === disciplineId)?.attendance : academic.attendance;
  return <>
    <label className="portal-filter">Filtrar por modalidade
      <select value={disciplineId} onChange={(event) => setDisciplineId(event.currentTarget.value)}>
        <option value="">Todas as modalidades</option>
        {[...new Map(academic.enrollments.map((item) => [item.disciplineId, item])).values()].map((item) => <option key={item.disciplineId} value={item.disciplineId}>{item.disciplineName}</option>)}
      </select>
    </label>
    <div className="portal-grid portal-summary" aria-live="polite">
      <article className="portal-card">
        <span className="eyebrow">Neste mês</span>
        <strong>{selectedSummary?.monthlyPercentage == null ? "Sem registros" : formatPercentage(selectedSummary.monthlyPercentage)}</strong>
        {selectedSummary?.monthlyPercentage != null && <progress aria-label="Frequência do mês" value={selectedSummary.monthlyPercentage} max={100}/>}
      </article>
      <article className="portal-card">
        <span className="eyebrow">Total de presenças</span>
        <strong>{selectedSummary?.attended ?? 0}</strong>
        <p>Em {selectedSummary?.recorded ?? 0} chamadas contabilizadas.</p>
      </article>
    </div>
    <p className="portal-help">O cálculo usa somente chamadas registradas de aulas realizadas. Aulas futuras, canceladas, sem chamada e justificadas não entram como falta.</p>
    <h2>Histórico de frequência</h2>
    {!attendance ? null : items.length ? <ul className="portal-record-list">{items.map((item, index) => <li className="portal-card" key={`${item.date}:${item.startsAt}:${item.className}:${index}`}>
      <span>{item.disciplineName} · {item.className}</span><strong>{attendanceLabel(item.status)}</strong>
      <time dateTime={`${item.date}T${item.startsAt}`}>{formatDate(item.date)} às {item.startsAt}</time>
    </li>)}</ul> : <p className="portal-empty" role="status">Não há chamadas registradas para esta seleção.</p>}
    {attendance?.limited && <p className="portal-help">Exibimos as 300 chamadas mais recentes.</p>}
  </>;
}

function SchedulePage({ academic, schedule, events, studentId }: { events: SchoolEvent[] | null; studentId:string; academic: Academic; schedule: ScheduleData | null }) {
  const byClass = new Map<string, ScheduleData["classes"]>();
  for (const item of academic.classes) byClass.set(item.classId, [...(byClass.get(item.classId) ?? []), item]);
  return <>
    <h2>Meus horários</h2>
    <ScheduleChanges schedule={schedule}/>
    {schedule && <ClassCalendar lessons={schedule.upcoming} next={schedule.nextClass} events={events ?? []} eventLink={`/portal/alunos/${encodeURIComponent(studentId)}/eventos/`}/>}
    {schedule?.nextClass ? <article className="portal-card portal-next-class"><span className="eyebrow">Próxima aula</span>
      <h3>{schedule.nextClass.disciplineName} · {schedule.nextClass.className}</h3>
      <p>{formatDate(schedule.nextClass.date)} · {schedule.nextClass.startsAt}–{schedule.nextClass.endsAt}</p>
      {schedule.nextClass.location && <p>{schedule.nextClass.location}</p>}
    </article> : schedule ? <p className="portal-empty" role="status">Não há próxima aula agendada para as turmas vinculadas.</p> : null}
    <h2>Turmas vinculadas</h2>
    {byClass.size ? <div className="portal-grid">{[...byClass.entries()].map(([id, sessions]) => <article className="portal-card" key={id}>
      <h3>{sessions[0].disciplineName} · {sessions[0].className}</h3>
      {sessions[0].location && <p>{sessions[0].location}</p>}
      {sessions.some((session) => session.weekday !== null) ? <ul>{sessions.filter((session) => session.weekday !== null).map((session) => <li key={`${session.weekday}:${session.startsAt}`}>{weekdayName(session.weekday!)} · {session.startsAt}–{session.endsAt}</li>)}</ul> : <p>Horário semanal não informado.</p>}
    </article>)}</div> : <p className="portal-empty" role="status">A escola ainda não vinculou turmas ativas a estas matrículas.</p>}
    <h2>Próximas aulas</h2>
    {schedule?.upcoming.length ? <ul className="portal-record-list">{schedule.upcoming.map((item, index) => <li className="portal-card" key={`${item.date}:${item.startsAt}:${item.classId}:${index}`}>
      <span>{item.disciplineName} · {item.className}</span><time dateTime={`${item.date}T${item.startsAt}`}>{formatDate(item.date)} · {item.startsAt}–{item.endsAt}</time>
      {item.location && <span>{item.location}</span>}
    </li>)}</ul> : schedule && <p className="portal-empty" role="status">Não há aulas futuras cadastradas para as turmas vinculadas.</p>}
    {schedule?.limited && <p className="portal-help">Exibimos as 30 próximas aulas.</p>}
  </>;
}

function ProgressionPage({ progression,student,csrf }: { progression: ProgressionData | null;student:string;csrf:string }) {
  const [disciplineId, setDisciplineId] = useState("");
  const modalities = progression?.modalities ?? [];
  const requested = new URLSearchParams(location.search).get("modalidade");
  const selected = disciplineId || modalities.find(item => item.disciplineId === requested)?.disciplineId || modalities[0]?.disciplineId || "";
  const current = modalities.find((item) => item.disciplineId === selected);
  const historyOnly=new URLSearchParams(location.search).get("aba")==="historico";
  const tenure = current?.tenure;
  const events = progression?.events.filter((item) => item.disciplineId === selected) ?? [];
  return <>
    {!progression ? null : modalities.length ? <>
      <label className="portal-filter">Modalidade
        <select value={selected} onChange={(event) => setDisciplineId(event.currentTarget.value)}>
          {modalities.map((item) => <option key={item.disciplineId} value={item.disciplineId}>{item.disciplineName}</option>)}
        </select>
      </label>
      {!historyOnly?<><article className="portal-card portal-grade"><div><span className="eyebrow">Graduação atual · {current?.disciplineName}</span>
        <h3>{current?.current?.name ?? "Ainda não registrada"}</h3>
        {current?.current && <p>Registro em {formatDate(current.current.date)}</p>}</div>
        {current?.current && <GraduationBelt color={current.current.color}/>}
      </article>
      {current?.journey?.length&&<section className="portal-card"><h3>Jornada das faixas</h3>
        <ol className="study-path">{current.journey.map((belt,index)=>{
          const now=current.journey!.findIndex(b=>b.id===current.current?.id);
          const records=events.filter(event=>event.newLevelId===belt.id);
          return <li key={belt.id} aria-current={now===index?"step":undefined}>
            <i className="study-belt" style={{backgroundColor:belt.color??undefined}}/>
            <strong>{belt.name}</strong>
            <small>{now===index?"Atual":now<0?"":index===now+1?"Próxima":index<now?"Anterior":"Futura"}</small>
            {belt.months!=null&&index+1<current.journey!.length&&<small>Mínimo de {belt.months} meses</small>}
            {records.map(r=><details key={r.id}><summary>{formatDate(r.promotionDate)}</summary>{eventTypeLabel(r.eventType)} · {r.previousLevel?r.previousLevel+" → ":""}{r.newLevel}
            {r.certificates?.map((id,i)=><a key={id} href={`/portal/alunos/${student}/certificados/?registro=${id}`}>Certificado relacionado {i+1} →</a>)}</details>)}
            {index<=now&&<a href={`/portal/alunos/${student}/biblioteca/?modalidade=${selected}&faixa=${belt.id}`}>Estudar · {belt.name}</a>}
          </li>
        })}</ol>
        <a href={"/portal/alunos/"+student+"/certificados/"}>Consultar certificados →</a>
      </section>}
      {tenure && <section className="portal-card belt-time" aria-label="Permanência na faixa">
        <span className="eyebrow">Tempo na graduação</span>
        <h3>{tenure.next ? 'Próxima graduação · '+tenure.next : tenure.status === 'maximum' ? 'Graduação máxima cadastrada' :
          tenure.status === 'review' ? 'Sequência oficial ainda não vinculada' : 'Data de graduação não informada'}</h3>
        {tenure.percent !== null && <progress aria-label="Tempo cumprido na faixa" max={100} value={tenure.percent}/>}
        <div>
          {tenure.elapsed !== null && <span>{tenure.elapsed} {tenure.elapsed === 1 ? "dia cumprido" : "dias cumpridos"}</span>}
          {tenure.remaining !== null && <strong>{tenure.remaining === 0 ? 'Prazo mínimo atingido' : tenure.remaining === 1 ? '1 dia restante' : tenure.remaining+' dias restantes'}</strong>}
        </div>
        {tenure.due && <p>Prazo mínimo de {tenure.months} {tenure.months === 1 ? "mês" : "meses"} em {formatDate(tenure.due)}.</p>}
        {tenure.status === 'maximum' && <p>Sem prazo definido para uma próxima graduação.</p>}
      </section>}
      <Curriculum key={student} student={student} csrf={csrf} discipline={selected}/>
      <AssessmentHistory assessments={progression.assessments.filter((item) => item.disciplineId === selected)} />
      </>:<>
      <h2>Histórico de graduações</h2>
      {events.length ? <ol className="portal-record-list">{events.map((event) => <li className="portal-card" key={event.id}>
        <span>{eventTypeLabel(event.eventType)}</span><strong>{event.previousLevel ? `${event.previousLevel} → ` : ""}{event.newLevel}</strong>
        <time dateTime={event.promotionDate}>{formatDate(event.promotionDate)}</time>
      </li>)}</ol> : <p className="portal-empty" role="status">Ainda não há graduações registradas nesta modalidade.</p>}
      {progression.limited && <p className="portal-help">Exibimos os 300 registros mais recentes.</p>}
      </>}
    </> : <p className="portal-empty" role="status">Não há modalidades vinculadas para consultar progressão.</p>}
    <p className="portal-help">A tela apresenta somente registros confirmados pela escola. Ela não calcula datas futuras de promoção nem elegibilidade para exame.</p>
  </>;
}


function AssessmentHistory({ assessments }: { assessments: SharedAssessment[] }) {
  const series = new Map<string, { label: string; entries: Array<{ id: string; date: string; value: string | number }> }>();
  for (const assessment of [...assessments].reverse()) {
    for (const criterion of assessment.template.criteria) {
      const scale = criterion.scale;
      const signature = scale.type === "numeric" ? [scale.type, scale.min, scale.max] : [scale.type, ...scale.options];
      const key = JSON.stringify([assessment.templateId, criterion.id, criterion.name, signature]);
      const history = series.get(key) ?? { label: `${assessment.template.name} · ${criterion.name}`, entries: [] };
      history.entries.push({ id: assessment.id, date: assessment.assessedOn, value: assessment.results[criterion.id] });
      series.set(key, history);
    }
  }
  const comparable = [...series.entries()].filter(([, item]) => item.entries.length > 1);
  return <section>
    <h2>Avaliações compartilhadas</h2>
    {assessments.length === 0 ? <p className="portal-empty">Ainda não há avaliações compartilhadas nesta modalidade.</p> :
      <ol className="portal-record-list">{assessments.map((item) => <li className="portal-card" key={item.id}>
        <h3>{item.template.name}</h3>
        <p>{item.template.levelName} · <time dateTime={item.assessedOn}>{formatDate(item.assessedOn)}</time></p>
        {item.feedback && <p>{item.feedback}</p>}
        <dl>{item.template.criteria.map((criterion) => <div key={criterion.id}>
          <dt>{criterion.name}</dt><dd>{item.results[criterion.id]}
            {criterion.scale.type === "numeric" && <> (escala de {criterion.scale.min} a {criterion.scale.max})</>}
          </dd>
        </div>)}</dl>
      </li>)}</ol>}
    {comparable.length > 0 && <><h3>Evolução por critério</h3>
      {comparable.map(([key, item]) => <article className="portal-card" key={key}>
        <h4>{item.label}</h4>
        <ol>{item.entries.map((entry) => <li key={entry.id}>
          <time dateTime={entry.date}>{formatDate(entry.date)}</time> · {entry.value}
        </li>)}</ol>
      </article>)}
    </>}
  </section>;
}

function YearReview({data}:{data:AchievementData}){
 const [year,set]=useState(data.years?.[0]?.year);
 if(!year)return null;
 const labels:Record<string,string>={classes:"Aulas frequentadas",promotions:"Promoções registradas",events:"Eventos frequentados",techniques:"Registros de domínio confirmado",starts:"Inícios de matrícula",awards:"Conquistas"};
 const rows=data.years?.filter(row=>row.year===year)??[];
 const text=["Retrospectiva · "+year,...rows.map(r=>labels[r.kind]+" · "+r.total)].join("\n");
 return <section className="portal-card"><h3>Retrospectiva marcial</h3>
 <label className="portal-filter">Ano<select value={year} onChange={e=>set(Number(e.target.value))}>{[...new Set(data.years?.map(r=>r.year))].map(y=><option key={y}>{y}</option>)}</select></label>
 <p>Todas as modalidades · somente registros disponíveis</p>
 <div className="portal-grid">{rows.map(r=><div key={r.kind}><strong>{r.total}</strong> {labels[r.kind]}</div>)}</div>
 {data.canExport&&<a download={"retrospectiva-"+year+".txt"} href={"data:text/plain;charset=utf-8,"+encodeURIComponent(text)}>Salvar resumo individual</a>}</section>
}

function AchievementsPage({ data, academic }: { data: AchievementData | null; academic: Academic }) {
  const [discipline, setDiscipline] = useState("");
  const modalities = academic.enrollments.map(item => ({ id: item.disciplineId, name: item.disciplineName }))
    .filter((item, index, rows) => rows.findIndex(other => other.id === item.id) === index);
  const visible = (target: string | null) => !discipline || target === null || target === discipline;
  return <section>
    <h2>Minhas Conquistas</h2>
    <label className="portal-filter">Modalidade
      <select value={discipline} onChange={event => setDiscipline(event.currentTarget.value)}>
        <option value="">Todas</option>
        {modalities.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    {!data ? null : <>
      {data.birthday && <p role="status">Feliz aniversário! Que seu novo ciclo seja cheio de boas experiências na escola.</p>}
      {data.challenges?.map(item=><article className="portal-card" key={item.id}><small>Desafio coletivo · até {item.ends.split("-").reverse().join("/")}</small><h3>{item.title}</h3>
        <progress aria-label={item.title} max={item.target} value={Math.min(item.total,item.target)}/> {item.total} de {item.target} participantes</article>)}
      <YearReview data={data}/>
      <section className="portal-card">
        <span className="eyebrow">Reconhecimentos da escola</span>
        <h3>Hall da Fama pessoal</h3>
        <ol className="study-path">
          {data.promotions?.filter(p=>visible(p.disciplineId)).map(p=><li key={p.id}>
            <i className="study-belt" style={{backgroundColor:p.color??undefined}}/>
            <strong>{p.name}</strong><small>{p.discipline}</small>
            <time dateTime={p.day}>{formatDate(p.day)}</time>
          </li>)}
        </ol>
        <a href={`/portal/alunos/${academic.student.id}/progresso/?aba=historico`}>Conferir registros e correções →</a>
      </section>
      <h3>Conquistas recebidas</h3>
      {data.awards.filter(item => visible(item.definition.disciplineId)).length ?
        <ol className="portal-record-list">{data.awards.filter(item => visible(item.definition.disciplineId)).map(item =>
          <li className="portal-card" key={item.id}><strong><span aria-hidden="true">{achievementSymbols[item.definition.icon] ?? "✦"} </span>{item.definition.name}</strong>
            <p>{item.definition.description}</p>
            {item.message && <p>{item.message}</p>}
            <time dateTime={item.awardedOn}>{formatDate(item.awardedOn)}</time>
          </li>)}</ol> : <p className="portal-empty">Ainda não há conquistas nesta modalidade.</p>}
      <h3>Próximos marcos</h3>
      {data.upcoming.filter(item => visible(item.disciplineId)).length ?
        <ol className="portal-record-list">{data.upcoming.filter(item => visible(item.disciplineId)).map(item =>
          <li className="portal-card" key={item.id}><strong><span aria-hidden="true">{achievementSymbols[item.icon] ?? "✦"} </span>{item.name}</strong><p>{item.description}</p>
            {item.rule !== "manual" && <p>Progresso: {item.progress} de {item.threshold}</p>}
          </li>)}</ol> : <p className="portal-empty">Não há próximos marcos visíveis.</p>}
    </>}
  </section>;
}

function CalendarDownload({event}:{event:SchoolEvent}){
 const time=(s:string)=>new Date(s).toISOString().replace(/[-:]/g,"").slice(0,15)+"Z";
 const clean=(s:string)=>s.replace(/([\\,;])/g,"\\$1").replace(/[\r\n]+/g," ");
 const calendar=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Shen Zhen Tao//Eventos//PT","BEGIN:VEVENT","UID:"+event.id+"@portal","DTSTAMP:"+time(new Date().toISOString()),"DTSTART:"+time(event.startsAt),"DTEND:"+time(event.endsAt),"SUMMARY:"+clean(event.name),"LOCATION:"+clean(event.location??""),"END:VEVENT","END:VCALENDAR",""].join("\r\n");
 return <a download="evento.ics" href={"data:text/calendar;charset=utf-8,"+encodeURIComponent(calendar)}>Adicionar à agenda</a>
}

function SchoolEventsPage({data,studentId,csrf,financialAccess,busy,setBusy,setMessage,refresh}:{data:SchoolEvent[]|null;studentId:string;csrf:string;financialAccess:boolean;busy:boolean;setBusy:(value:boolean)=>void;setMessage:(value:string)=>void;refresh:()=>Promise<void>}) {
  const [discipline,setDiscipline]=useState("");
  const modalities=Array.from(new Map(data?.flatMap(item=>item.disciplineId?[ [item.disciplineId,{id:item.disciplineId,name:item.disciplineName??"Modalidade"}] ]:[])??[]).values());
  async function request(event:SchoolEvent){setBusy(true);setMessage("");try{await api(`dependents/${encodeURIComponent(studentId)}/events/${encodeURIComponent(event.id)}/registrations`,{method:"POST",headers:{"X-CSRF-Token":csrf},body:JSON.stringify({studentId})});setMessage("Solicitação de inscrição enviada para aprovação.");await refresh();}catch(error){setMessage(error instanceof Error?error.message:"Não foi possível solicitar a inscrição.");}finally{setBusy(false);}}
  if (!data) return null;
  const now=Date.now();const visible=data.filter(item=>!discipline||!item.disciplineId||item.disciplineId===discipline);
  const label=(event:SchoolEvent)=>event.registration?.participationConfirmedAt?"Participação confirmada":event.registration?.attendanceStatus==="absent"?"Ausência registrada":event.registration?.status==="pending"?"Aguardando aprovação":event.registration?.status==="confirmed"?"Inscrição confirmada":event.registration?.status==="rejected"?"Inscrição recusada":event.registration?.status==="canceled"?"Inscrição cancelada":null;
  return <section><h2>Eventos</h2><label className="portal-filter">Modalidade<select value={discipline} onChange={e=>setDiscipline(e.currentTarget.value)}><option value="">Todas</option>{modalities.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{visible.length===0&&<p className="portal-empty" role="status">Não há eventos disponíveis para este perfil.</p>}<div className="portal-grid">{visible.map(event=>{const status=label(event);const opens=Date.parse(event.registrationOpensAt),closes=Date.parse(event.registrationClosesAt);const full=event.capacity!==null&&event.confirmedCount>=event.capacity;const available=event.state==="published"&&now<Date.parse(event.endsAt)&&!status&&now>=opens&&now<=closes&&!full;return <article className="portal-card" key={event.id}><span className="eyebrow">{event.eventType}</span><h3>{event.name}</h3>{event.state==="published"&&<CalendarDownload event={event}/>}{event.registration?.status==="confirmed"&&event.state==="published"&&<a href={`/portal/alunos/${studentId}/biblioteca/?evento=${event.id}`}>Consultar materiais do evento</a>}{event.description&&<p>{event.description}</p>}{event.participationNotes&&<details><summary>Orientações</summary><p>{event.participationNotes}</p></details>}<p><time dateTime={event.startsAt}>{new Date(event.startsAt).toLocaleString("pt-BR")}</time> – {new Date(event.endsAt).toLocaleString("pt-BR")}</p>{event.location&&<p>Local: {event.location}</p>}<p>{event.capacity===null?"Sem limite de vagas":`${event.confirmedCount}/${event.capacity} vagas confirmadas`}{full?" · Lotado":""}</p><p>{event.paid?financialAccess?`Participação paga · R$ ${(event.priceCents/100).toLocaleString("pt-BR",{minimumFractionDigits:2})}`:"Participação paga":"Participação gratuita"}</p>{status?<p role="status">{status}</p>:available?<button type="button" className="button" disabled={busy} onClick={()=>void request(event)}>Solicitar inscrição</button>:<p className="portal-empty" role="status">{event.state==="canceled"?"Evento cancelado":event.state==="completed"?"Evento concluído":full?"Sem vagas":now<opens?"Inscrições ainda não abriram":"Inscrições encerradas"}</p>}</article>;})}</div></section>;
}

function SchoolCertificatesPortalPage({ certificates, studentId }: { certificates: Certificate[] | null; studentId: string }) {
  const [downloading, setDownloading] = useState("");
  const [message, setMessage] = useState("");
  async function download(certificate: Certificate) {
    setDownloading(certificate.id); setMessage("");
    try {
      const response = await fetch(`/api/portal/dependents/${encodeURIComponent(studentId)}/certificates/${encodeURIComponent(certificate.id)}/pdf`, { credentials: "same-origin", cache: "no-store", redirect: "error" });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const detail = body && typeof body === "object" && "erro" in body && typeof body.erro === "string" ? body.erro : "PDF indisponível.";
        throw new Error(detail);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = `certificado-${certificate.id}.pdf`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível baixar o certificado."); }
    finally { setDownloading(""); }
  }
  const selectedId=new URLSearchParams(location.search).get("registro");
  const related=certificates?.find(c=>c.id===selectedId&&c.status==="active");
  const list=related?[related,...(certificates??[]).filter(c=>c.id!==related.id)]:certificates;
  return <section><h2>Meus certificados</h2><p>Os certificados e seus arquivos são exclusivos da conta com autorização acadêmica. O acesso não depende da situação das mensalidades.</p>
    {message && <p role="alert">{message}</p>}
    {!list ? null : list.length ? <ul className="portal-record-list">{list.map(item => <li className="portal-card" key={item.id}>{related===item&&<small>Relacionado à graduação</small>}
      <strong>{item.certificateTitle}</strong><span>{item.eventName} · {formatDate(item.eventDate)}</span>
      <span>{item.certificateType === "participation" ? "Participação" : "Conclusão"} · {item.workloadHours} horas</span>
      <span role="status">{item.status === "active" ? "Válido" : "Revogado"}</span>
      {item.status === "active" && <button type="button" className="button" disabled={Boolean(downloading)} onClick={() => void download(item)}>{downloading === item.id ? "Preparando PDF…" : "Baixar PDF"}</button>}
    </li>)}</ul> : <p className="portal-empty" role="status">Ainda não há certificados emitidos para este aluno.</p>}
  </section>;
}
