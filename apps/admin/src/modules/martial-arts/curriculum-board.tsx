import { Objectives, states, type Objective } from "./journey";
import { useScope } from "./context";
import { Link } from "react-router-dom";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Input, Select, Textarea } from "../../components/ui";
import { request, type Catalog } from "./curricula";

type Person = {
  event: string;
  level: string;
  discipline: string;
  since: string;
  released: boolean;
  revision: number;
  objective?: Objective;
  exams: string[];
  tenure: { next: string; elapsed: number; months: number; remaining: number | null; status: string };
  id: string;
  student: string;
  name: string;
  classes: string[];
  plans: string[];
  disciplineId: string;
  levelId: string;
};
type Grade = { result: string; feedback: string; internal: string };
type RecordRow = Grade & { id: string; item: string; plan: string; enrollment: string; date: string };
const labels = ["Não avaliado", "Em desenvolvimento", "Domínio confirmado"];
type Pending = Grade & { plan: string; item: string; enrollment: string; prior: string | null };
export function Board({
  data,
  url,
  csrf,
  exam,
  canOpen,
  canRelease,
  user,
}: {
  user: string;
  canOpen: boolean;
  canRelease: boolean;
  data: Catalog;
  url: string;
  csrf: string;
  exam: boolean;
}) {
  const [discipline, d] = useState(""),
    [level, l] = useState(""),
    [group, g] = useState(useScope().classId),
    [term, search] = useState("");
  const [path, pick] = useState(""),
    [tech, choose] = useState(""),
    [student, select] = useState(""),
    [mode, setMode] = useState("student");
  const [changes, edit] = useState<Record<string, Pending>>({}),
    [busy, wait] = useState(false),
    [notice, tell] = useState("");
  const [filter, setFilter] = useState(new URLSearchParams(location.search).get("criterios")??"");
  const query = useQuery({
    queryKey: [url, user, "assessment", exam],
    queryFn: () =>
      request<{ people: Person[]; history: RecordRow[] }>(url + "/assessment" + (exam ? "/preparation" : ""), csrf),
    gcTime: 0,
  });
  if (!query.data)
    return <p role="status">{query.isError ? "Acompanhamento indisponível." : "Carregando acompanhamento…"}</p>;
  const { people, history } = query.data;
  const plans = data.plans.filter(
    (p) =>
      p.state === "published" &&
      (!discipline || p.disciplineId === discipline) &&
      (!level || p.levelId === level) &&
      (!group || !p.classes.length || p.classes.includes(group)),
  );
  const plan = plans.find((p) => p.id === path) ?? plans[0];
  const items = plan?.document.modules.flatMap((m) => m.items).filter((i) => i.technical) ?? [];
  const filtered = people.filter(
    (s) =>
      (!group || s.classes.includes(group)) &&
      (!discipline || s.disciplineId === discipline) &&
      (!level || s.levelId === level) &&
      s.name.toLocaleLowerCase().includes(term.toLocaleLowerCase()),
  );
  const eligible = filtered.filter((s) => s.plans.includes(plan?.id ?? ""));
  const selected = eligible.find((s) => s.id === student) ?? eligible[0];
  const target = items.find((i) => i.id === tech) ?? items[0];
  const rows =
    mode === "student"
      ? selected
        ? items.map((i) => ({ s: selected, i }))
        : []
      : group && target
        ? eligible.map((s) => ({ s, i: target }))
        : [];
  const filters = (
    <div className="curr-filters">
      <label>
        Modalidade
        <Select
          value={discipline}
          onChange={(e) => {
            d(e.target.value);
            g("");
            l("");
          }}
        >
          <option value="">Todas</option>
          {data.disciplines.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
      </label>
      <label>
        Turma
        <Select value={group} onChange={(e) => g(e.target.value)}>
          <option value="">Todas</option>
          {data.classes
            .filter((c) => !discipline || c.disciplineId === discipline)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </Select>
      </label>
      <label>
        Faixa
        <Select value={level} onChange={(e) => l(e.target.value)}>
          <option value="">Todas</option>
          {data.levels
            .filter((c) => !discipline || c.disciplineId === discipline)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </Select>
      </label>
      <label>
        Buscar aluno
        <Input type="search" value={term} onChange={(e) => search(e.target.value)} />
      </label>
    </div>
  );
  if (exam) {
    const count = (s: Person) => {
      const skills = plans
        .filter((p) => s.plans.includes(p.id))
        .flatMap((p) =>
          p.document.modules
            .flatMap((m) => m.items)
            .filter((i) => i.required && i.technical)
            .map(
              (i) =>
                history.find((h) => h.plan === p.id && h.item === i.id && h.enrollment === s.id)?.result ??
                labels[0],
            ),
        );
      return {
        total: skills.length,
        confirmed: skills.filter((x) => x === labels[2]).length,
        developing: skills.filter((x) => x === labels[1]).length,
      };
    };
    const visible = filtered.filter((s) => {
      const a = count(s);
      switch (filter) {
        case "near":
          return s.objective?.near===true;
        case "met": case "unknown": case "unset": case "objectives":
          return s.objective?.state===(filter==="objectives"?"pending":filter);
        case "ready":
          return s.objective?.items.some(i=>i.unit==="dias"&&i.status==="met");
        case "pending":
          return a.total > a.confirmed;
        case "done":
          return a.total > 0 && a.total === a.confirmed;
        case "released":
          return s.released;
        case "linked":
          return !!s.exams.length;
        default:
          return true;
      }
    });
    async function decide(s: Person) {
      wait(true);
      tell("");
      try {
        await request(url + "/assessment/clearance", csrf, {
          enrollment: s.id,
          event: s.event,
          revision: s.revision ?? 0,
          released: !s.released,
        });
        await query.refetch();
        tell("Decisão registrada. Use Exames para gerenciar inscrições.");
      } catch (e) {
        tell(e instanceof Error ? e.message : "Não foi possível registrar.");
      } finally {
        wait(false);
      }
    }
    return (
      <section className="curr-flow">
        {filters}
        <div className="curr-filters">
          <label>
            Situação
            <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(states).map(([key,label])=><option value={key==="pending"?"objectives":key} key={key}>{label}</option>)}
              <option value="near">Próximos do prazo configurado</option>
              <option value="ready">Prazo atingido</option>
              <option value="pending">Domínio pendente</option>
              <option value="done">Domínio obrigatório confirmado</option>
              <option value="released">Liberados para exame</option>
              <option value="linked">Com exame vinculado</option>
            </Select>
          </label>
          <Link to="/martial-arts/exams">Gerenciar exames →</Link>
        </div>
        <p role="status">{notice || "A liberação é uma decisão do professor. A inscrição é feita em Exames."}</p>
        {!visible.length && <p>Nenhum aluno nesta seleção.</p>}
        {visible.map((s) => {
          const a = count(s),
            t = s.tenure;
          return (
            <article className="school-panel curr-flow" key={s.id}>
              <h3>{canOpen?<Link to={`/martial-arts/students/${s.student}?modalidade=${s.disciplineId}#jornada`}>{s.name} · Ficha</Link>:s.name}</h3>
              {s.objective&&<Objectives data={s.objective}/>}
              <p>
                {s.discipline} · {s.level??"Graduação não registrada"} {t.next ? " → " + t.next : ""}
                {s.since&&" · Desde "+s.since.split("-").reverse().join("/")}
              </p>
              <div className="curr-filters">
                <div>
                  <strong>Permanência</strong>
                  <p>{t.elapsed===null?"Sem data de graduação":t.elapsed+" dias corridos"}</p>
                  <p>
                    {s.objective?.uncertain?"Conferir interrupções":s.objective?.policy==="exclude"?"Prazo em dias ativos":t.remaining === null
                      ? "Sem prazo definido"
                      : t.months +
                        (t.months === 1 ? " mês · " : " meses · ") +
                        (t.remaining ? t.remaining + " dias restantes" : "Prazo atingido")}
                  </p>
                </div>
                <div>
                  <strong>Estudo</strong>
                  {s.event&&s.levelId?<Study url={url} csrf={csrf} id={s.id} />:<p>Sem graduação vinculada</p>}
                </div>
                <div>
                  <strong>Domínio obrigatório</strong>
                  {a.total ? (
                    <>
                      <p>
                        {a.confirmed} de {a.total} confirmados
                      </p>
                      <p>
                        {a.developing} em desenvolvimento · {a.total - a.confirmed - a.developing} sem avaliação
                      </p>
                    </>
                  ) : (
                    <p>Sem itens avaliáveis</p>
                  )}
                </div>
              </div>
              <div className="school-action-row">
                <strong>{s.released ? "Liberado" : "Sem liberação"}</strong>
                {canRelease && s.event && s.levelId && (
                  <Button disabled={busy} onClick={() => void decide(s)}>
                    {s.released ? "Revogar liberação" : "Liberar para exame"}
                  </Button>
                )}
                {s.exams.length > 0 && (
                  <span>Exames vinculados · {s.exams.map((x) => x.split("-").reverse().join("/")).join(", ")}</span>
                )}
              </div>
            </article>
          );
        })}
      </section>
    );
  }
  async function save() {
    wait(true);
    const errors: string[] = [];
    const remaining = { ...changes };
    for (const [key, row] of Object.entries(changes)) {
      try {
        await request(url + "/assessment", csrf, row);
        delete remaining[key];
      } catch (e) {
        errors.push(
          (people.find((s) => s.id === row.enrollment)?.name ?? "Aluno") +
            " — " +
            (e instanceof Error ? e.message : "Falha ao salvar"),
        );
      }
    }
    await query.refetch();
    edit(remaining);
    wait(false);
    tell(errors.join(" · ") || "Avaliações registradas e compartilhadas.");
  }
  return (
    <section className="curr-flow">
      {filters}
      <div className="curr-filters">
        <label>
          Currículo
          <Select value={plan?.id ?? ""} onChange={(e) => pick(e.target.value)}>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.document.title} · v{p.version} · {p.level}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Avaliar
          <Select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="student">Por aluno</option>
            <option value="tech">Por técnica</option>
          </Select>
        </label>
        {mode === "student" ? (
          <label>
            Aluno
            <Select value={selected?.id ?? ""} onChange={(e) => select(e.target.value)}>
              {eligible.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
        ) : (
          <label>
            Técnica
            <Select value={target?.id ?? ""} onChange={(e) => choose(e.target.value)}>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      {mode === "tech" && !group ? (
        <p>Escolha uma turma para avaliar por técnica.</p>
      ) : (
        !rows.length && <p>Não há itens avaliáveis para esta seleção.</p>
      )}
      {plan &&
        rows.map(({ i, s }) => {
          const key = [plan.id, s.id, i.id].join("/");
          const past = history.filter((r) => r.enrollment === s.id && r.plan === plan.id && r.item === i.id);
          const last = past[0];
          const current = changes[key] ?? {
            enrollment: s.id,
            plan: plan.id,
            item: i.id,
            prior: last?.id ?? null,
            result: last?.result ?? labels[0]!,
            feedback: last?.feedback ?? "",
            internal: last?.internal ?? "",
          };
          const patch = (v: Partial<Grade>) => edit({ ...changes, [key]: { ...current, ...v } });
          return (
            <article key={key} className="school-panel curr-flow">
              <div className="curr-filters">
                <div>
                  <strong>{mode === "student" ? i.title : s.name}</strong>
                  <p>{last ? last.date.split("-").reverse().join("/") : "Sem avaliação"}</p>
                </div>
                <label>
                  Resultado
                  <Select
                    disabled={busy}
                    value={current.result}
                    onChange={(e) => patch({ result: e.target.value })}
                  >
                    {labels.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </Select>
                </label>
              </div>
              <details>
                <summary>Feedback e histórico ({past.length})</summary>
                <div className="curr-flow">
                  <label>
                    Feedback compartilhado
                    <Textarea
                      disabled={busy}
                      value={current.feedback}
                      onChange={(e) => patch({ feedback: e.target.value })}
                    />
                  </label>
                  <label>
                    Observação interna
                    <Textarea
                      disabled={busy}
                      value={current.internal}
                      onChange={(e) => patch({ internal: e.target.value })}
                    />
                  </label>
                  {past.map((r) => (
                    <p key={r.id}>
                      {r.date.split("-").reverse().join("/")} · {r.result} · {r.feedback}
                    </p>
                  ))}
                </div>
              </details>
            </article>
          );
        })}
      <div className="school-action-row">
        <Button className="primary" disabled={busy || !Object.keys(changes).length} onClick={() => void save()}>
          Salvar e compartilhar ({Object.keys(changes).length})
        </Button>
        <Button disabled={busy} onClick={() => edit({})}>
          Descartar alterações
        </Button>
      </div>
      <p role="status">{notice}</p>
    </section>
  );
}

function Study({ url, csrf, id }: { url: string; csrf: string; id: string }) {
  const [summary, set] = useState("");
  async function check() {
    set("Consultando…");
    try {
      const r = await request<{ done: number; total: number }>(url + "/assessment/study/" + id, csrf);
      set(
        r.total
          ? r.done + " de " + r.total + (r.total === 1 ? " obrigatório consultado" : " obrigatórios consultados")
          : "Sem materiais obrigatórios disponíveis",
      );
    } catch {
      set("Consulta indisponível");
    }
  }
  return (
    <div>
      {summary ? (
        <p role="status">{summary}</p>
      ) : (
        <Button onClick={() => void check()}>Ver consulta de materiais</Button>
      )}
    </div>
  );
}
