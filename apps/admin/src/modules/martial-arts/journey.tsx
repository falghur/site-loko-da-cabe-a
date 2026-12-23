import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal } from "../../components/modal";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";

type User = { org: Organization; user: Identity };
type Rule = {
  classes: number | null;
  frequency: number | null;
  technical: string;
  proximity: number | null;
  interruptions: string | null;
  routines: boolean;
  curriculum: boolean;
  finalReview: boolean;
  revision: number;
  savedAt: string;
};
type Fact = { day: string; kind: string; label: string };
type Summary = { period: string; attended: number; recorded: number; percent: number | null; events: Fact[] };
type Track = {
  discipline: string;
  title: string;
  rank: { name: string | null; since: string | null };
  enabled: boolean;
  days: number | null;
  start: string | null;
  elapsed: number | null;
  months: Summary[];
  years: Summary[];
  timeline: Fact[];
  objective: Objective & { stats: Summary };
  feedback: {
    id: string;
    teacher: string | null;
    day: string;
    strengths: string;
    development: string;
    guidance: string;
    shared: boolean;
    level: string | null;
    percent: number | null;
  }[];
};
export type Objective = {
  state: "met" | "pending" | "unknown" | "unset";
  near: boolean;
  uncertain: boolean;
  policy: string | null;
  items: { label: string; value: number | null; unit: string; target: number; status: string }[];
  review: string[];
};
export const states = {
  met: "Critérios objetivos cumpridos",
  pending: "Critérios pendentes",
  unknown: "Informações insuficientes",
  unset: "Sem critérios objetivos",
};
export function Objectives({ data }: { data: Objective }) {
  return (
    <div className="jm-results">
      <strong>{states[data.state]}</strong>
      {data.items.map((i) => (
        <span key={i.label}>
          {i.label} · {i.value?.toLocaleString("pt-BR") ?? "Indisponível"}
          {i.unit === "%" ? "%" : ""} · mínimo {i.target}
          {i.unit === "%" ? "%" : " " + (i.target === 1 ? i.unit.slice(0, -1) : i.unit)}
          {i.status === "met" ? " · Cumprido" : i.status === "unknown" ? "" : " · Pendente"}
        </span>
      ))}
      {data.review.length > 0 && <small>Decisão do professor · {data.review.join(" · ")}</small>}
    </div>
  );
}
function useRecord<T>(path: string, user: Identity) {
  const client = useQueryClient();
  const queryKey = [user.id, path];
  const query = useQuery({
    queryKey,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const r = await adminRequest(path, { signal });
      if (!r.ok) throw Error();
      return (await r.json()) as T;
    },
  });
  const save = useMutation({
    mutationFn: async (body: object) => {
      const r = await adminRequest(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
    },
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  return { data: query.data, save, error: query.isError };
}
export function Requirements({
  org,
  user,
  level,
  close,
}: { level: { id: string; name: string; minimumAttendance: number | null }; close: () => void } & User) {
  const { data, save, error } = useRecord<Rule[]>(
    "/admin/martial-arts/" + org.id + "/levels/" + level.id + "/requirements",
    user,
  );
  const current = data?.[0];
  return (
    <Modal drawer title={"Requisitos · " + level.name} busy={save.isPending} close={close}>
      {!data ? (
        <p role="status">{error ? "Configuração indisponível." : "Carregando requisitos…"}</p>
      ) : (
        <form
          className="stock-form"
          key={current?.revision ?? 0}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const number = (key: string) => Number(f.get(key)) || null;
            save.mutate({
              classes: number("classes"),
              frequency: number("frequency"),
              proximity: number("proximity"),
              interruptions: f.get("interruptions") || null,
              technical: f.get("technical"),
              curriculum: f.has("curriculum"),
              routines: f.has("routines"),
              finalReview: f.has("finalReview"),
              revision: current?.revision ?? 0,
            });
          }}
        >
          <p>Use o prazo da faixa. Campos vazios mantêm os critérios já cadastrados no nível.</p>
          <label>
            Presenças mínimas
            <input
              type="number"
              min={1}
              max={100000}
              name="classes"
              defaultValue={current?.classes ?? ""}
              placeholder={level.minimumAttendance?.toString()}
            />
          </label>
          <label>
            Frequência mínima (%)
            <input type="number" min={1} max={100} name="frequency" defaultValue={current?.frequency ?? ""} />
          </label>
          <label>
            Interrupções no prazo
            <select name="interruptions" defaultValue={current?.interruptions ?? ""}>
              <option value="">Sem definição</option>
              <option value="include">Contar tempo corrido</option>
              <option value="exclude">Contar somente dias ativos</option>
            </select>
          </label>
          <label>
            Proximidade do prazo (dias)
            <input type="number" min={1} max={36500} name="proximity" defaultValue={current?.proximity ?? ""} />
          </label>
          <fieldset>
            <legend>Confirmação pelo professor</legend>
            {(
              [
                ["curriculum", "Currículo obrigatório"],
                ["routines", "Rotinas marciais"],
                ["finalReview", "Avaliação final"],
              ] as const
            ).map(([key, label]) => (
              <label className="jm-check" key={key}>
                <input type="checkbox" name={key} defaultChecked={current?.[key]} />
                {label}
              </label>
            ))}
            <label>
              Requisitos técnicos
              <textarea name="technical" maxLength={2000} defaultValue={current?.technical} />
            </label>
          </fieldset>
          <button className="button primary" disabled={save.isPending}>
            Salvar requisitos
          </button>
          <p role="status">
            {save.isError
              ? "Não foi possível salvar. Atualize e confira a versão."
              : save.isSuccess
                ? "Requisitos salvos."
                : ""}
          </p>
          {data.length > 0 && (
            <details>
              <summary>Histórico de versões</summary>
              {data.map((r) => (
                <p key={r.revision}>
                  v{r.revision} · {new Date(r.savedAt).toLocaleDateString("pt-BR")} · {r.classes ?? "—"} aulas ·{" "}
                  {r.frequency ?? "—"}% · {r.technical}
                </p>
              ))}
            </details>
          )}
        </form>
      )}
    </Modal>
  );
}
const date = (v: string) => v.split("-").reverse().join("/");
function Summaries({ rows, label }: { rows: Summary[]; label: string }) {
  return (
    <details>
      <summary>{label}</summary>
      {!rows.length && <p>Sem registros em períodos encerrados.</p>}
      {rows.map((r) => (
        <p key={r.period}>
          <strong>{date(r.period)}</strong> ·{" "}
          {r.recorded ? r.attended + " de " + r.recorded + " chamadas · " + r.percent + "%" : "Sem chamadas"}
          {r.events.map((e, i) => (
            <span key={i}>
              {" "}
              · {e.kind} — {e.label}
            </span>
          ))}
        </p>
      ))}
    </details>
  );
}
export function StudentJourney({ org, user, student }: User & { student: string }) {
  const { data, save, error } = useRecord<{ tracks: Track[] }>(
    "/admin/martial-arts/" + org.id + "/students/" + student + "/journey",
    user,
  );
  const [id, select] = useState(new URLSearchParams(location.search).get("modalidade"));
  const track = data?.tracks.find((t) => t.discipline === id) ?? data?.tracks[0];
  const stats = track?.objective.stats;
  return (
    <details className="school-panel jm-file" id="jornada" open={location.hash === "#jornada"}>
      <summary>Jornada marcial e feedback</summary>
      {!track ? (
        <p role="status">
          {error ? "Jornada indisponível." : data ? "Sem modalidade vinculada." : "Carregando jornada…"}
        </p>
      ) : (
        <div className="jm-results" key={track.discipline}>
          <label>
            Modalidade da jornada
            <select
              value={track.discipline}
              disabled={save.isPending}
              onChange={(e) => {
                select(e.target.value);
                save.reset();
              }}
            >
              {data?.tracks.map((t) => (
                <option key={t.discipline} value={t.discipline}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
          <strong>
            {track.rank.name ?? "Sem graduação"} {track.rank.since && "· " + date(track.rank.since)}
          </strong>
          <span>
            {track.start ? "Ingresso em " + date(track.start) : "Ingresso indisponível"} · {track.days ?? "—"}{" "}
            dias ativos · {track.elapsed ?? "—"} dias desde o ingresso
          </span>
          <span>
            {stats?.recorded
              ? "Frequência na graduação · " + stats.percent?.toLocaleString("pt-BR") + "%"
              : "Sem chamadas na graduação"}
          </span>
          <Objectives data={track.objective} />
          {track.enabled && (
            <details>
              <summary>Registrar feedback</summary>
              <form
                className="stock-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  save.mutate(
                    {
                      discipline: track.discipline,
                      strengths: f.get("strengths"),
                      development: f.get("development"),
                      guidance: f.get("guidance"),
                      shared: f.has("shared"),
                    },
                    { onSuccess: () => form.reset() },
                  );
                }}
              >
                <label>
                  Pontos positivos
                  <textarea maxLength={2000} name="strengths" />
                </label>
                <label>
                  Aspectos a desenvolver
                  <textarea maxLength={2000} name="development" />
                </label>
                <label>
                  Orientações
                  <textarea maxLength={2000} name="guidance" />
                </label>
                <label className="jm-check">
                  <input type="checkbox" name="shared" />
                  Compartilhar este registro com o aluno e responsáveis acadêmicos
                </label>
                <button className="button primary" disabled={save.isPending}>
                  Salvar feedback
                </button>
                <p role="status">
                  {save.isSuccess
                    ? "Feedback registrado."
                    : save.isError
                      ? "Confira se você preencheu ao menos uma observação e tente novamente."
                      : ""}
                </p>
              </form>
            </details>
          )}
          {track.feedback.map((n) => (
            <p key={n.id}>
              <strong>
                {date(n.day)} · {n.teacher ?? "Equipe"} · {n.shared ? "Compartilhado" : "Interno"}
              </strong>
              <br />
              {n.level ?? "Sem graduação"} ·{" "}
              {n.percent === null ? "Sem chamadas" : n.percent.toLocaleString("pt-BR") + "%"}
              <br />
              {[n.strengths, n.development, n.guidance].filter(Boolean).join(" · ")}
            </p>
          ))}
          <details>
            <summary>Linha do tempo</summary>
            {track.timeline.map((e, i) => (
              <p key={i}>
                {date(e.day)} · {e.kind} · {e.label}
              </p>
            ))}
          </details>
          <Summaries rows={track.months} label="Resumos mensais" />
          <Summaries rows={track.years} label="Retrospectivas" />
        </div>
      )}
    </details>
  );
}
