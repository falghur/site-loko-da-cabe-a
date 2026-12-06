import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { sessionPage } from "./attendance";
import { formatBrl } from "./school-ui";
import { schoolLinks } from "./navigation";

const operational = z.object({
  activeStudents: z.number(), activeEnrollments: z.number(), activeDisciplines: z.number(),
  activeInstructors: z.number(), activeClasses: z.number(), todayClasses: z.number(),
  recentAttendance: z.number(), upcomingExams: z.number(), newInquiries: z.number(), upcomingTrials: z.number(),
});
const financial = z.object({ receivedThisMonth: z.string(), outstanding: z.string(), overdue: z.string(), dueWithinWeek: z.number() });
const labels: Record<keyof z.infer<typeof operational>, string> = {
  activeStudents: "Alunos ativos", activeEnrollments: "Matrículas ativas", activeDisciplines: "Modalidades ativas",
  activeInstructors: "Professores ativos", activeClasses: "Turmas ativas", todayClasses: "Horários regulares de hoje",
  recentAttendance: "Marcações nos últimos 7 dias", upcomingExams: "Exames futuros",
  newInquiries: "Novas solicitações", upcomingTrials: "Aulas experimentais agendadas",
};
const schoolDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
export function Dashboard({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}`;
  const key = ["school", user.id, org.id];
  const has = (permission: string) => org.permissions.includes("martial_arts." + permission);
  const { data: metrics, ...op } = useQuery({
    queryKey: [...key, "dashboard"], enabled: has("dashboard.read"),
    queryFn: async ({ signal }) => operational.parse(await (await adminRequest(root + "/dashboard", { signal })).json()),
  });
  const fin = useQuery({
    queryKey: [...key, "dashboard-finance"], enabled: has("reports.read"),
    queryFn: async ({ signal }) => financial.parse(await (await adminRequest(root + "/dashboard/finance", { signal })).json()),
  });
  const now = new Date();
  const from = schoolDate.format(now);
  const to = schoolDate.format(new Date(now.getTime() + 6 * 86400000));
  const canSeeSessions = has("attendance.read") || has("attendance.assigned.read");
  const upcoming = useQuery({
    queryKey: [...key, "sessions", from, to], enabled: canSeeSessions,
    queryFn: async ({ signal }) => sessionPage.parse(
      await (await adminRequest(root + "/sessions?" + new URLSearchParams({ from, to }), { signal })).json(),
    ),
  });
  const sessions = upcoming.data?.items.filter(item => item.status !== "cancelled").sort((a, b) =>
    a.date.localeCompare(b.date) || a.startsAt.localeCompare(b.startsAt)).slice(0, 5);
  const shortcuts = schoolLinks(org).filter(link =>
    ["students", "attendance", "enrollments", "finance", "inquiries"].some(route => link.path.endsWith("/" + route)));
  return <div className="school-page dashboard-reference">
    <PageHeading title="Visão geral da escola" description={org.name}
      actions={has("classes.read") && <Link className="button primary" to="/martial-arts/classes">Consultar turmas</Link>} />
    {has("dashboard.read") && (op.isPending ? <Loading>Carregando indicadores…</Loading>
      : op.isError ? <Feedback title="Indicadores indisponíveis" error />
      : metrics && <section className="school-panel"><h2>Operação da escola</h2><dl className="dashboard-metrics" aria-label="Indicadores da escola">
        {Object.entries(labels).map(([key, label]) => <div className="dashboard-metric" key={key}>
          <dt>{label}</dt><dd>{metrics[key as keyof typeof labels].toLocaleString("pt-BR")}</dd>
        </div>)}
      </dl></section>)}
    {canSeeSessions && <section className="school-panel">
      <h2>Próximas sessões registradas</h2>
      {upcoming.isPending ? <Loading>Carregando sessões…</Loading>
        : upcoming.isError ? <p role="alert">Não foi possível carregar as sessões.</p>
        : sessions?.length ? <ul className="dashboard-sessions">{sessions.map(item => <li key={item.id}>
          <strong>{item.className}</strong>
          <span>{shortDate.format(new Date(item.date + "T00:00:00Z"))} · {item.startsAt}–{item.endsAt}</span>
        </li>)}</ul> : <p>Nenhuma sessão registrada nos próximos sete dias.</p>}
      <Link to="/martial-arts/attendance" className="button">Abrir presenças</Link>
    </section>}
    {has("reports.read") && (fin.isPending ? <Loading>Carregando financeiro…</Loading>
      : fin.isError ? <Feedback title="Financeiro indisponível" error />
      : <section className="school-panel">
        <h2>Financeiro</h2>
        <dl className="dashboard-metrics" aria-label="Resumo financeiro">
          <div className="dashboard-metric"><dt>Recebido no mês</dt><dd>{formatBrl(fin.data.receivedThisMonth)}</dd></div>
          <div className="dashboard-metric"><dt>Saldo pendente</dt><dd>{formatBrl(fin.data.outstanding)}</dd></div>
          <div className="dashboard-metric"><dt>Saldo vencido</dt><dd>{formatBrl(fin.data.overdue)}</dd></div>
          <div className="dashboard-metric"><dt>Vencimentos em 7 dias</dt><dd>{fin.data.dueWithinWeek}</dd></div>
        </dl>
      </section>)}
    {shortcuts.length > 0 && <section className="school-panel">
      <h2>Atalhos de operação</h2>
      <div className="stock-actions">{shortcuts.map(link => <Link className="button" key={link.path} to={link.path}>{link.name}</Link>)}</div>
    </section>}
  </div>;
}
