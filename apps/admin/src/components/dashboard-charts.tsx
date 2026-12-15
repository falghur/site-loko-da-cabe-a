import { useEffect, useRef, type ReactNode } from "react";
import { ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, LinearScale, LineController, LineElement, PointElement, Tooltip } from "chart.js";
import "./dashboard-charts.css";

Chart.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController, LinearScale, LineController, LineElement, PointElement, Tooltip);

type Point = { label: string; value: number; display?: string };
type Series = { label: string; points: Point[]; note: string; displayTotal?: string };
const number = new Intl.NumberFormat("pt-BR");
const total = (points: Point[]) => points.reduce((sum, point) => sum + point.value, 0);

function currencyTick(cents: number) {
  const value = BigInt(Math.round(cents));
  return "R$ " + number.format(value / 100n) + (value % 100n ? "," + String(value % 100n).padStart(2,"0") : "");
}

function Plot({ kind, series }: { kind: "bar" | "line" | "doughnut"; series: Pick<Series, "label" | "points"> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { label, points } = series;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let chart: Chart | undefined;
    function draw(element: HTMLCanvasElement) {
      chart?.destroy();
      const style = getComputedStyle(element);
      const color = (name: string) => style.getPropertyValue(name).trim();
      const primary = color("--primary");
      const ink = color("--muted-foreground");
      const values = points.map(point => point.value);
      const labels = points.map(point => point.label);
      const currency = points.some(point => point.display);
      const tooltip = { callbacks: { label: ({dataIndex}: {dataIndex: number}) => {
        const point = points[dataIndex];
        return (kind !== "doughnut" ? label : point.label)+" · "+(point.display ?? number.format(point.value));
      } } };
      const common = { plugins: { tooltip }, maintainAspectRatio: false, responsive: true, animation: false, locale: "pt-BR" } as const;
      if (kind === "doughnut") {
        chart = new Chart(element, {
          type: "doughnut",
          data: { labels, datasets: [{ data: values, backgroundColor: points.map((_, i) => color("--slice-"+i)),
            borderColor: color("--surface"), borderWidth: 2, hoverOffset: 3 }] },
          options: { ...common, cutout: "73%", layout: { padding: 3 } },
        });
      } else {
        chart = new Chart(element, {
          type: kind,
          data: { labels, datasets: [{ label, data: values, backgroundColor: primary, borderColor: primary, pointRadius: points.length > 32 ? 0 : 2, borderWidth: kind === "line" ? 2 : 0, maxBarThickness: 44, borderRadius: 6 }] },
          options: { ...common, interaction: { mode: "index", intersect: false },
            scales: {
              x: { grid: { display: false }, border: { display: false }, ticks: { color: ink, maxRotation: 0, autoSkip: true, autoSkipPadding: 8, maxTicksLimit: 12 } },
              y: { beginAtZero: true, border: { display: false }, grid: { color: color("--border") },
                ticks: { color: ink, precision: 0, maxTicksLimit: 5,
                  callback: value => currency ? currencyTick(Number(value)) : number.format(Number(value)) } },
            },
          },
        });
      }
    }
    draw(canvas);
    const theme = new MutationObserver(() => draw(canvas));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-admin-business"] });
    return () => { theme.disconnect(); chart?.destroy(); };
  }, [kind, label, points]);
  return <canvas ref={ref} aria-hidden="true"/>;
}

export function DashboardCharts({ title, subtitle, groups, period, series, groupTotal, selection, groupControl, groupFilter, periodFilter }: {
  groupFilter?: ReactNode; periodFilter?: ReactNode;
  selection: [0 | 1, (value: 0 | 1) => void]; groupControl?: ReactNode;
  title: string; subtitle: string; groupTotal?: string; groups: Point[]; period: string; series: [Series, Series];
}) {
  const [index, setIndex] = selection;
  const selected = series[index];

  const size = groupTotal ? groups.filter(p=>p.value>0).length : total(groups);
  const slices = groups.length <= 5 ? groups : [...groups.slice(0,4), { label: "Outras", value: total(groups.slice(4)) }];
  return <div className="overview-charts">
    <section className="panel chart-card">
      <header className="chart-header"><div><h2>{title}</h2><p>{subtitle}{groupTotal && " · "+groupTotal}</p></div>{groupControl}
        {groupFilter && <div className="chart-toolbar">{groupFilter}</div>}
      </header>
      {size ? <div className="chart-composition">
        <div className="chart-ring">
          <Plot kind="doughnut" series={{ label: title, points: slices }}/>
          <div><strong>{number.format(size)}</strong><span>{groupTotal ? size === 1 ? "Tipo" : "Tipos" : "Total"}</span></div>
        </div>
        <dl>{slices.map(({ label, value, display }, i) =>
          <div key={label+i}><dt><i style={{ background: 'var(--slice-'+i+')' }}/>{label}</dt><dd>{display ?? number.format(value)}</dd></div>)}</dl>
      </div> : <p className="chart-empty">Nenhum registro para exibir.</p>}
    </section>
    <section className="panel chart-card">
      <header className="chart-header">
        <div><h2>{period}</h2><p aria-live="polite">{selected.label} · {selected.displayTotal ?? number.format(total(selected.points))}</p></div>
        {periodFilter && <div className="chart-toolbar">{periodFilter}</div>}
      </header>
      <div role="group" className="chart-switch" aria-label="Indicador do período">
          {series.map(({ label }, i) => <button key={label} type="button" aria-pressed={i === index}
            onClick={() => setIndex(i === 0 ? 0 : 1)}>{label}</button>)}
        </div>

      <TrendBody selected={selected}/>
    </section>
  </div>;
}

function TrendBody({selected, kind = "bar"}: {selected: Series; kind?: "line" | "bar"}) {
  const hasData = selected.points.some(p => p.value > 0);
  return <>
      {hasData ? <div className="chart-bars"><Plot kind={kind} series={selected}/></div>
        : <p className="chart-empty">Nenhum registro nesse período.</p>}
      <p>{selected.note}</p>
      {hasData && <details className="chart-data"><summary>Ver valores</summary>
      <ul className="chart-values" aria-label={selected.label}>
        {selected.points.map(point => <li key={point.label}><span>{point.label}</span><strong>{point.display ?? number.format(point.value)}</strong></li>)}
      </ul></details>}
  </>;
}

export function TrendCard({series, kind}: {series: Series; kind: "bar" | "line"}) {
  return <section className="panel chart-card">
    <header className="chart-header"><div><h2>{series.label}</h2><p>{series.displayTotal}</p></div></header>
    <TrendBody selected={series} kind={kind}/>
  </section>;
}
