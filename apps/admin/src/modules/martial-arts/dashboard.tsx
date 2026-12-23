import { SchoolPending } from "../../app/notifications";
import { useState } from "react";
import { ChartFilter, dayTick, monthTick, periodLabel, useChartPeriod } from "../../components/chart-period";
import { DashboardCharts } from "../../components/dashboard-charts";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { sessionPage } from "./attendance";
import { formatBrl } from "./school-ui";
import { schoolLinks } from "./navigation";

const operational = z.object({
  disciplines: z.array(z.object({ label: z.string(), value: z.number() })),
  days: z.array(z.object({ date: z.iso.date(), total: z.number(), attended: z.number() })),
  activeStudents: z.number(), activeEnrollments: z.number(), activeDisciplines: z.number(),
  activeInstructors: z.number(), activeClasses: z.number(), todayClasses: z.number(),
  recentAttendance: z.number(), upcomingEvents:z.number(), upcomingExams: z.number(), newInquiries: z.number(), upcomingTrials: z.number(),
});
const financial = z.object({ receivedThisMonth: z.string(), outstanding: z.string(), overdue: z.string(), dueWithinWeek: z.number() });
const labels: Record<Exclude<keyof z.infer<typeof operational>, "days" | "disciplines">, string> = {
  activeStudents: "Alunos ativos", activeEnrollments: "Matrículas ativas", activeDisciplines: "Modalidades ativas",
  activeInstructors: "Professores ativos", activeClasses: "Turmas ativas", todayClasses: "Horários regulares de hoje",
  recentAttendance: "Marcações nos últimos 7 dias", upcomingExams: "Exames futuros", upcomingEvents:"Eventos publicados em andamento ou futuros",
  newInquiries: "Novas solicitações", upcomingTrials: "Aulas experimentais agendadas",
};
const schoolDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
export function Dashboard({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}`;
  const key = ["school", user.id, org.id];
  const has = (permission: string) => org.permissions.includes("martial_arts." + permission);
  const [enrollmentStatus,setEnrollmentStatus] = useState("active");
  const selection = useState<0 | 1>(0);
  const { dates, controls } = useChartPeriod("7d","Período da frequência");
  const params = new URLSearchParams({ ...dates, enrollmentStatus }).toString();
  const { data: metrics, ...op } = useQuery<z.infer<typeof operational>>({
    queryKey: [...key, "dashboard", params], enabled: has("dashboard.read"),
    placeholderData: (previous, query) => query?.queryKey[1] === user.id && query.queryKey[2] === org.id ? previous : undefined,
    queryFn: async ({ signal }) => operational.parse(await (await adminRequest(root + "/dashboard?" + params, { signal })).json()),
  });
  const fin = useQuery({
    queryKey: [...key, "dashboard-finance"], enabled: has("reports.read"),
    queryFn: async ({ signal }) => financial.parse(await (await adminRequest(root + "/dashboard/finance", { signal })).json()),
  });
  const monthly = (metrics?.days.length ?? 0) > 90;
  function attendancePoints(key: "total" | "attended") {
    const groups = new Map<string,number>();
    for (const day of metrics?.days ?? []) {
      const label = monthly ? monthTick(day.date) : dayTick(day.date);
      groups.set(label,(groups.get(label) ?? 0)+day[key]);
    }
    return Array.from(groups,([label,value])=>({label,value}));
  }
  const now = new Date();
  const from = schoolDate.format(now);
  const to = schoolDate.format(new Date(now.getTime() + 6 * 86400000));
  const canSeeSessions = has("attendance.read") || has("attendance.assigned.read");
  const upcoming = useQuery({
    queryKey: [...key, "sessions", from, to], enabled: canSeeSessions,refetchInterval:30000,
    queryFn: async ({ signal }) => sessionPage.parse(
      await (await adminRequest(root + "/sessions?" + new URLSearchParams({ from, to }), { signal })).json(),
    ),
  });
  const sessions = upcoming.data?.items.filter(item => item.status !== "cancelled").sort((a, b) =>
    a.date.localeCompare(b.date) || a.startsAt.localeCompare(b.startsAt)).slice(0, 5);
  const shortcuts = schoolLinks(org).filter(link =>
    ["students", "attendance", "enrollments", "finance", "inquiries"].some(route => link.path.endsWith("/" + route)));
  const agenda = [
    ["upcomingTrials","inquiries.read","inquiries"],
    ["upcomingExams","exams.read","exams"],
    ["upcomingEvents","events.read","events"]
  ] as const;
  const highlights=agenda.filter(([key,permission])=>has(permission)&&metrics?.[key]);
  return <div className="school-page dashboard-reference">
    <PageHeading title="Início" description={org.name}
      actions={has("classes.read") && <Link className="button primary" to="/martial-arts/classes">Consultar turmas</Link>} />
    <SchoolPending userId={user.id} org={org}/>
    {highlights.length>0&&metrics&&<section className="school-panel"><h2>Agenda da escola</h2>
      <div className="stock-actions">{highlights.map(([name,,path])=>
        <Link key={name} className="button" to={"/martial-arts/"+path}>{labels[name]} · {metrics[name]}</Link>)}</div>
    </section>}
    {canSeeSessions && <section className="school-panel">
      <h2>Aulas de hoje e próximas sessões</h2>
      {upcoming.data?.planned?.map(s=><p key={s.classId+s.startsAt}>Hoje · {s.startsAt}–{s.endsAt} · {s.className} · Sem chamada aberta</p>)}
      {upcoming.isPending ? <Loading>Carregando sessões…</Loading>
        : upcoming.isError ? <p role="alert">Não foi possível carregar as sessões.</p>
        : sessions?.length ? <ul className="dashboard-sessions">{sessions.map(item => <li key={item.id}>
          <strong>{item.className}</strong>
          <span>{shortDate.format(new Date(item.date + "T00:00:00Z"))} · {item.startsAt}–{item.endsAt}
            {item.windowState==="open"?" · Chamada aberta":item.windowState==="review"?" · Conferir chamada":""}</span>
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
    {has("dashboard.read") && (op.isPending ? <Loading>Carregando indicadores…</Loading>
      : op.isError ? <Feedback title="Indicadores indisponíveis" error />
      : metrics && <>
        <details className="school-panel"><summary>Indicadores e evolução da escola</summary><DashboardCharts selection={selection} periodFilter={controls}
          groupFilter={<ChartFilter><select aria-label="Situação das matrículas" value={enrollmentStatus} onChange={e=>setEnrollmentStatus(e.target.value)}>
              <option value="active">Ativas</option><option value="suspended">Suspensas</option>
              <option value="ended">Encerradas</option><option value="all">Todas</option>
            </select></ChartFilter>}
          title="Matrículas por modalidade" subtitle="Quantidade de matrículas por modalidade" groups={metrics.disciplines}
          period="Frequência" series={[
            { label: "Marcações", points: attendancePoints("total"),
              note: periodLabel(dates)+" · Inclui faltas." },
            { label: "Presenças", points: attendancePoints("attended"),
              note: periodLabel(dates)+" · Inclui atrasos." },
          ]}/>
        <section className="school-panel"><h2>Operação da escola</h2><dl className="dashboard-metrics" aria-label="Indicadores da escola">
        {Object.entries(labels).filter(([name])=>!agenda.some(([key])=>key===name)&&(name!=="newInquiries"||has("inquiries.read"))).map(([key, label]) => <div className="dashboard-metric" key={key}>
          <dt>{label}</dt><dd>{metrics[key as keyof typeof labels].toLocaleString("pt-BR")}</dd>
        </div>)}
      </dl></section></details></>)}
    {shortcuts.length > 0 && <section className="school-panel">
      <h2>Atalhos de operação</h2>
      <div className="stock-actions">{shortcuts.map(link => <Link className="button" key={link.path} to={link.path}>{link.name}</Link>)}</div>
    </section>}
  </div>;
}
