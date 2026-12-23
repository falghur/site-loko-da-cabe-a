import { useState } from "react";
import "./martial-journey.css";

type Fact = { id: string; day: string; kind: string; label: string; discipline: string | null };
type Report = {
  period: string;
  recorded: number;
  percent: number | null;
  attended: number;
  best: number;
  peaks: string[];
  events: Fact[];
};
type Track = {
  discipline: string;
  title: string;
  start: string | null;
  elapsed: number | null;
  days: number | null;
  periods: { start: string; end: string }[] | null;
  timeline: Fact[];
  months: Report[];
  years: Report[];
  feedback: {
    id: string;
    teacher: string | null;
    day: string;
    strengths: string;
    development: string;
    guidance: string;
  }[];
  objective: {
    state: string;
    policy: string | null;
    uncertain: boolean;
    months: number | null;
    items: { label: string; unit: string; value: number | null; target: number; status: string }[];
    review: string[];
  };
};
export type Journal = { tracks: Track[]; years: Report[]; global: Fact[]; canExport: boolean };
const date = (d: string) => d.split("-").reverse().join("/");
const status: Record<string, string> = {
  met: "Cumprido",
  pending: "Pendente",
  progress: "Em andamento",
  unknown: "Indisponível",
};
const month = (n: string) => new Date(2000, Number(n) - 1, 1).toLocaleDateString("pt-BR", { month: "long" });
const pct = (n: number) => n.toLocaleString("pt-BR") + "%";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
function Facts({ events, tracks }: { events: Fact[]; tracks?: Track[] }) {
  return events.length ? (
    <ol className="mj-facts">
      {events.map((e) => (
        <li key={e.kind + e.id}>
          <time dateTime={e.day}>{date(e.day)}</time>
          <div>
            <strong>{e.kind}</strong> · {e.label}
            {tracks && e.discipline && <small>{tracks.find((t) => t.discipline === e.discipline)?.title}</small>}
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <p>Sem acontecimentos registrados neste período.</p>
  );
}

function Progress({ track: t, student }: { track: Track; student: string }) {
  const { items, state, review, uncertain, months } = t.objective;
  const pending = items.filter((i) => i.status === "pending" || i.status === "progress");
  const attendance = pending.some((i) => i.unit !== "dias");
  return (
    <>
      <div className="mj-heading">
        <h3>Na graduação atual</h3>
        <small>{t.title}</small>
      </div>
      <div className="mj-metrics">
        {items.map((i) => (
          <div key={i.label}>
            <span>{i.label}</span>
            <strong>
              {i.value === null
                ? "Indisponível"
                : i.unit === "%"
                  ? pct(i.value)
                  : i.value + " " + (i.value === 1 ? i.unit.slice(0, -1) : i.unit)}
            </strong>
            <small>
              Mínimo de {i.target}
              {i.unit === "%" ? "%" : " " + (i.target === 1 ? i.unit.slice(0, -1) : i.unit)}
            </small>
            {i.value !== null && (
              <progress aria-label={i.label} value={Math.min(i.target, i.value)} max={i.target} />
            )}
            <small>{status[i.status]}</small>
          </div>
        ))}
      </div>
      {!items.length && <p>Sem requisitos objetivos configurados para este nível.</p>}
      {t.start && t.periods === null && (
        <p>Histórico de matrícula incompleto. Não foi possível confirmar todos os períodos ativos e chamadas.</p>
      )}
      {uncertain && <p>Prazo de {months} meses. Consulte o professor sobre a contagem das interrupções.</p>}
      {review.length > 0 && (
        <div>
          <strong>Dependem do professor</strong>
          <ul>
            {review.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mj-next">
        <strong>Próximos passos</strong>
        {state === "met" ? (
          <p>Você cumpriu os critérios objetivos. Converse com o professor sobre a avaliação.</p>
        ) : pending.length ? (
          <p>
            {attendance ? "Acompanhe as chamadas que contam para sua graduação. " : ""}
            {pending.some((i) => i.unit === "dias") && "O tempo mínimo ainda está em andamento."}
          </p>
        ) : (
          <p>Converse com o professor sobre a sua evolução.</p>
        )}
        {attendance && (
          <a href={`/portal/alunos/${student}/frequencia/?modalidade=${t.discipline}`}>Consultar frequência →</a>
        )}
        <a href="#estudo-atual">Consultar materiais e avaliação →</a>
      </div>
      <small>A graduação depende da avaliação e aprovação do professor.</small>
      {t.feedback.map((n) => (
        <div className="mj-note" key={n.id}>
          <strong>
            {n.teacher || "Feedback do professor"} · {date(n.day)}
          </strong>
          {n.strengths && <p>Pontos positivos · {n.strengths}</p>}
          {n.development && <p>A desenvolver · {n.development}</p>}
          {n.guidance && <p>Orientações · {n.guidance}</p>}
        </div>
      ))}
    </>
  );
}

function Monthly({ track, requested }: { track: Track; requested: string }) {
  const [key, choose] = useState(requested);
  const report = track.months.find((m) => m.period === key) ?? track.months[0];
  if (!report) return <p>Ainda não há registros em meses encerrados.</p>;
  const previous = track.months[track.months.indexOf(report) + 1];
  return (
    <>
      <label>
        Mês encerrado
        <select value={report.period} onChange={(e) => choose(e.target.value)}>
          {track.months.map((m) => (
            <option value={m.period} key={m.period}>
              {date(m.period)}
            </option>
          ))}
        </select>
      </label>
      <div className="mj-metrics">
        {[report, previous].map(
          (r) =>
            r && (
              <div key={r.period}>
                <span>
                  {date(r.period)} {r === previous ? "· registro anterior" : ""}
                </span>
                {r.percent === null ? (
                  <strong>Sem chamadas</strong>
                ) : (
                  <>
                    <strong>{pct(r.percent)} de frequência</strong>
                    <small>
                      {r.attended} {plural(r.attended, "presença", "presenças")} em {r.recorded}{" "}
                      {plural(r.recorded, "chamada", "chamadas")}
                    </small>
                  </>
                )}
              </div>
            ),
        )}
      </div>
      {!!report.events.length && <Facts events={report.events} />}
    </>
  );
}

function highlights(r: Report) {
  const promotions = r.events.filter((e) => e.kind === "Graduação").length;
  const awards = r.events.filter((e) => e.kind === "Conquista").length;
  const events = r.events.filter((e) => e.kind === "Evento").length;
  const exams = r.events.filter((e) => e.kind === "Exame").length;
  const lines: [string, string][] = [];
  if (r.percent !== null)
    lines.push(
      [String(r.attended), plural(r.attended, "presença", "presenças")],
      [pct(r.percent), "frequência"],
    );
  if (promotions)
    lines.push([String(promotions), plural(promotions, "graduação registrada", "graduações registradas")]);
  if (awards) lines.push([String(awards), plural(awards, "conquista confirmada", "conquistas confirmadas")]);
  if (events) lines.push([String(events), plural(events, "evento frequentado", "eventos frequentados")]);
  if (exams) lines.push([String(exams), plural(exams, "exame realizado", "exames realizados")]);
  return lines;
}

// Only public branding, period and aggregate counts enter the local image.
async function poster(r: Report, title: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  const logo = new Image();
  logo.src = "/branding/shen-zhen-tao-symbol-dark.webp";
  await logo.decode();
  ctx.fillStyle = "#171618";
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = "#b52330";
  ctx.fillRect(0, 0, 1080, 23);
  ctx.globalCompositeOperation = "screen";
  ctx.drawImage(logo, 80, 90, 130, 130);
  ctx.globalCompositeOperation = "source-over";
  const label = (text: string, y: number, size: number, color = "#fff") => {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px sans-serif`;
    ctx.fillText(text, 85, y, 900);
  };
  label("SHEN ZHEN TAO", 300, 46);
  label("Minha jornada", 437, 88);
  label(r.period, 635, 200, "#f8bf88");
  label(title, 743, 46);
  const lines = highlights(r);
  const spacing = lines.length === 6 ? 148 : 165;
  lines.forEach(([value, text], i) => {
    label(value, 915 + spacing * i, 85);
    label(text, 966 + spacing * i, 39, "#e8d9cc");
  });
  label("RETROSPECTIVA MARCIAL", 1810, 34, "#f8bf88");
  return canvas.toDataURL("image/png");
}

function Chapters({
  r,
  title,
  tracks,
  canExport,
  close,
}: {
  r: Report;
  title: string;
  tracks?: Track[];
  canExport: boolean;
  close: () => void;
}) {
  const [page, set] = useState(0);
  const [image, preview] = useState("");
  const [error, fail] = useState(false);
  const chapters = [{ name: "Meu ano", value: r.period, detail: title }];
  if (r.percent !== null)
    chapters.push({
      name: "Minha frequência",
      value: pct(r.percent),
      detail:
        r.attended +
        " " +
        plural(r.attended, "presença", "presenças") +
        " em " +
        r.recorded +
        " " +
        plural(r.recorded, "chamada", "chamadas"),
    });
  if (r.best)
    chapters.push({
      name: "Maior participação",
      value: String(r.best),
      detail: "Presenças por mês · " + r.peaks.map(month).join(", "),
    });
  const groups = [...new Set(r.events.map((e) => e.kind))];
  for (const name of groups)
    chapters.push({
      name,
      value: String(r.events.filter((e) => e.kind === name).length),
      detail: "Registros do ano",
    });
  chapters.push({ name: "Minha jornada", value: r.period, detail: title });
  const last = page === chapters.length - 1;
  const chapter = chapters[page]!;
  return (
    <>
      <div className="mj-story">
        <div className="mj-heading">
          <img src="/branding/shen-zhen-tao-symbol-dark.webp" alt="Shen Zhen Tao" width="52" height="52" />
          <span>
            {page + 1} de {chapters.length}
          </span>
        </div>
        <progress value={page + 1} max={chapters.length} aria-label="Capítulo da retrospectiva" />
        <div key={page} aria-live="polite">
          <span>{chapter.name}</span>
          <strong>{chapter.value}</strong>
          <span>{chapter.detail}</span>
        </div>
        <div className="mj-heading">
          <button type="button" disabled={!page} onClick={() => set(page - 1)}>
            ← Anterior
          </button>
          {last ? (
            <button type="button" onClick={close}>
              Voltar à jornada
            </button>
          ) : (
            <button type="button" onClick={() => set(page + 1)}>
              Próximo →
            </button>
          )}
        </div>
      </div>
      {groups.includes(chapter.name) && (
        <Facts events={r.events.filter((e) => e.kind === chapter.name)} tracks={tracks} />
      )}
      {last && (
        <div>
          {highlights(r).map(([n, t]) => (
            <p key={t}>
              {n} · {t}
            </p>
          ))}
        </div>
      )}
      {canExport && highlights(r).length > 0 && (
        <div className="mj-export">
          <button
            type="button"
            onClick={() =>
              void poster(r, title)
                .then(preview)
                .catch(() => fail(true))
            }
          >
            Ver prévia da imagem
          </button>
          {error && <p role="alert">Não foi possível gerar a imagem neste navegador.</p>}
          {image && (
            <>
              <img
                src={image}
                alt={highlights(r)
                  .map((h) => h.join(" "))
                  .join(", ")}
              />
              <a href={image} download={`minha-jornada-${r.period}.png`}>
                Baixar imagem PNG
              </a>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function MartialJourney({ data, track: t, student }: { data: Journal; track: Track; student: string }) {
  const requested = new URLSearchParams(location.search).get("resumo") ?? "";
  const [tab, choose] = useState(requested.length === 4 ? 3 : requested.length === 7 ? 2 : 0);
  const [all, toggle] = useState(requested.length === 4);
  const [year, setYear] = useState(requested);
  const years = all ? data.years : t.years;
  const report = years.find((r) => r.period === year) ?? years[0];
  return (
    <section id="jornada" className="j-block mj" aria-label="Jornada marcial">
      <div className="mj-tabs">
        {["Progresso", "Linha do tempo", "Resumo mensal", "Retrospectiva"].map((name, i) => (
          <button type="button" key={name} aria-pressed={tab === i} onClick={() => choose(i)}>
            {name}
          </button>
        ))}
      </div>
      {tab === 0 && <Progress track={t} student={student} />}
      {tab === 1 && (
        <>
          <div className="mj-heading">
            <h3>Minha trajetória</h3>
            <small>{t.title}</small>
          </div>
          <p>
            {t.start
              ? "Desde " + date(t.start) + " · " + t.elapsed + " dias corridos"
              : "Ingresso não informado"}{" "}
            · {t.days === null ? "Tempo ativo indisponível" : t.days + " dias ativos"}
          </p>
          {!!t.periods?.length && (
            <details>
              <summary>Períodos ativos e interrupções</summary>
              {t.periods.map((p, i) => (
                <p key={p.start}>
                  {i > 0 ? "Retorno · " : ""}
                  {date(p.start)} até {date(p.end)}
                </p>
              ))}
            </details>
          )}
          <Facts events={t.timeline} />
          {!!data.global.length && (
            <details>
              <summary>Registros sem modalidade específica</summary>
              <Facts events={data.global} />
            </details>
          )}
        </>
      )}
      {tab === 2 && <Monthly track={t} requested={requested} />}
      {tab === 3 && (
        <>
          <div className="mj-heading">
            <label>
              Visão
              <select value={all ? "all" : "one"} onChange={(e) => toggle(e.target.value === "all")}>
                <option value="one">{t.title}</option>
                <option value="all">Todas as modalidades</option>
              </select>
            </label>
            {report && (
              <label>
                Ano civil
                <select value={report.period} onChange={(e) => setYear(e.target.value)}>
                  {years.map((y) => (
                    <option key={y.period}>{y.period}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {report ? (
            <Chapters
              key={String(all) + report.period}
              r={report}
              tracks={all ? data.tracks : undefined}
              title={all ? "Todas as modalidades" : t.title}
              canExport={data.canExport}
              close={() => choose(0)}
            />
          ) : (
            <p>Ainda não há registros em anos encerrados.</p>
          )}
        </>
      )}
    </section>
  );
}
