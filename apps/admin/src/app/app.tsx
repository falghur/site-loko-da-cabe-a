import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Button, Feedback, Loading, Panel } from "../components/ui";
import { ManagedUsers } from "../features/access/users";
import { Login } from "../features/auth/login";
import { ApiError, authApi } from "../lib/auth-api";
import { clearSession, discardScopedQueries, sessionKey } from "../lib/session-cache";
import { adminModules } from "../modules";
import { ModuleOverview } from "../modules/overview";
import { inventoryLinks } from "../modules/automotive/inventory/navigation";
import { schoolLinks } from "../modules/martial-arts/navigation";
import { Shell } from "./shell";

const SchoolRoutes = lazy(async () => ({ default: (await import("../modules/martial-arts/routes")).SchoolRoutes }));
const InventoryRoutes = lazy(async () => ({ default: (await import("../modules/automotive/inventory/routes")).InventoryRoutes }));

export function App() {
  const cache = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const session = useQuery({
    queryKey: sessionKey, queryFn: ({ signal }) => authApi.session(signal),
    refetchInterval: 30_000, gcTime: 0,
  });
  const { refetch } = session;
  const dirty = useRef(false);
  const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  const changingContext = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [expired, setExpired] = useState(false);
  const previousIdentity = useRef<string | null>(null);
  const autoSelected = useRef<string | null>(null);

  const context = session.data;
  const scope = context ? `${context.user.id}:${context.user.organization?.id ?? ""}` : null;

  useEffect(() => {
    if (previousIdentity.current && !scope && session.isSuccess) {
      setExpired(true);
      autoSelected.current = null;
    }
    if (session.isSuccess && previousIdentity.current !== scope) {
      // The initial session has no prior scope. Its children may already be fetching.
      if (previousIdentity.current !== null) void discardScopedQueries(cache, scope);
      previousIdentity.current = scope;
    }
  }, [cache, scope, session.isSuccess]);

  const changeContext = useCallback(async (action: () => Promise<void>, failure: string, logout = false, destination?: string) => {
    if (changingContext.current) return;
    if (dirty.current && !window.confirm("Há alterações em aberto. Deseja sair sem salvar?")) return;
    changingContext.current = true;
    setBusy(true);
    setMessage("");
    try {
      await action();
      if (logout) {
        previousIdentity.current = null;
        autoSelected.current = null;
        setExpired(false);
        await clearSession(cache);
      } else {
        await discardScopedQueries(cache);
        await refetch();
        if (destination) void navigate(destination);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await clearSession(cache);
      } else {
        setMessage(failure);
        await refetch();
      }
    } finally {
      changingContext.current = false;
      setBusy(false);
    }
  }, [cache, navigate, refetch]);

  const user = context?.user;
  const choices = (context?.organizations ?? []).flatMap(company => adminModules
    .filter(module => module.allows(company)).map(module => ({ company, module })));
  const selected = choices.find(choice => choice.company.id === user?.organization?.id);
  const requested = location.pathname === "/login" && typeof location.state?.from === "string"
    ? location.state.from : location.pathname;
  const initial = choices.find(({ module }) => requested === module.path || requested.startsWith(module.path + "/")) ?? choices[0];
  const single = context?.organizations.length === 1 ? context.organizations[0] : null;
  const initialId = !selected && (initial?.company.id ?? (!user?.organization && single?.id));
  const autoSelectKey = user && initialId ? user.id + ":" + initialId : null;

  useEffect(() => {
    if (!autoSelectKey || !initialId || !user || busy || session.isError || autoSelected.current === autoSelectKey) return;
    autoSelected.current = autoSelectKey;
    void changeContext(() => authApi.select(initialId, user.csrf), "Não foi possível abrir o módulo. Selecione uma organização.");
  }, [autoSelectKey, busy, changeContext, session.isError, initialId, user]);

  if (session.isPending) return <main className="center-page"><Loading>Verificando sessão…</Loading></main>;
  if (session.isError) return <main className="center-page">
    <Feedback title="Painel indisponível" error>
      <p>Não foi possível verificar sua sessão.</p>
      <Button onClick={() => void session.refetch()} disabled={session.isFetching}>Tentar novamente</Button>
    </Feedback>
  </main>;
  if (!context) {
    if (location.pathname !== "/login") return <Navigate replace to="/login" state={{ from: location.pathname }} />;
    return <Login expired={expired} onLogin={async () => {
      setExpired(false);
      await refetch();
    }} />;
  }
  if (location.pathname === "/login") {
    const from = location.state?.from;
    return <Navigate replace to={typeof from === "string" && (from === "/usuarios" || from.startsWith("/automotive/") || from.startsWith("/martial-arts/") || adminModules.some(({ path }) => path === from)) ? from : "/"} />;
  }

  if (autoSelectKey && !message && (busy || autoSelected.current !== autoSelectKey)) return <main className="center-page" aria-busy="true" aria-label="Abrindo módulo" />;
  const organization = context.user.organization;
  const modules = organization ? adminModules.filter((module) => module.allows(organization)) : [];
  const openModule = (id: string) => {
    const choice = choices.find(({ company }) => company.id === id);
    if (!choice) return;
    if (organization?.id === id) { void navigate(choice.module.path); return; }
    void changeContext(() => authApi.select(id, context.user.csrf), "Não foi possível abrir o módulo.", false, choice.module.path);
  };
  return <Shell user={context.user} choices={choices} modules={modules} inventory={inventoryLinks(organization)} school={schoolLinks(organization)} busy={busy}
    onSelect={openModule}
    onLogout={() => void changeContext(() => authApi.logout(context.user.csrf), "Não foi possível sair. Tente novamente.", true)}>
    {message && <p className="error" role="alert">{message}</p>}
    {busy ? <Loading>Atualizando sessão…</Loading> : <Routes>
      <Route index element={selected ? <Navigate replace to={selected.module.path} />
        : choices.length ? <p role="status">Escolha o módulo no menu superior.</p>
        : context.user.platformAdmin ? <Navigate replace to="/usuarios" />
        : <Panel><h2>Nenhum módulo disponível</h2>
          <p>Sua conta ainda não possui acesso aos módulos. Solicite acesso ao responsável.</p></Panel>} />
      <Route path="/usuarios" element={context.user.platformAdmin ? <ManagedUsers key={context.user.id} user={context.user} /> : <Feedback title="Acesso negado" error />} />
      <Route path="/automotive/*" element={<Suspense fallback={<Loading>Carregando estoque…</Loading>}><InventoryRoutes key={scope} user={context.user} organization={organization} setDirty={setDirty} /></Suspense>} />
      <Route path="/martial-arts/*" element={<Suspense fallback={<Loading>Carregando escola…</Loading>}><SchoolRoutes key={scope} user={context.user} organization={organization} /></Suspense>} />
      {adminModules.filter(({ path }) => path !== "/automotive" && path !== "/martial-arts").map((module) => <Route key={module.path} path={module.path}
        element={<ModuleOverview module={module} organization={organization} />} />)}
      <Route path="*" element={<Feedback title="Página não encontrada">
        <Link to="/">Voltar ao início</Link>
      </Feedback>} />
    </Routes>}
  </Shell>;
}
