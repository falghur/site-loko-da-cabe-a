import { useEffect, useState } from "react";
import "./curriculum.css";
type Item = {
  id: string;
  title: string;
  notes: string;
  required: boolean;
  technical: boolean;
  ref: string | null;
  kind: string;
  available: boolean;
  viewed: boolean;
  position: number;
  duration: number;
};
type Path = {
  id: string;
  disciplineId: string;
  discipline: string;
  level: string;
  color: string;
  current: boolean;
  title: string;
  description: string;
  notes: string;
  version: number;
  modules: { title: string; notes: string; items: Item[] }[];
};
type Result = {
  technical: { id: string; disciplineId: string; items: { id: string; required: boolean; result: string }[] }[];
  available: boolean;
  canRecord: boolean;
  plans: Path[];
  modalities?: { id: string; name: string; allowed: boolean }[];
  levels?: { id: string; disciplineId: string; current: boolean; name: string }[];
};
export function Curriculum({ student, csrf, discipline }: { student: string; csrf: string; discipline?: string }) {
  const [data, set] = useState<Result>(),
    [error, fail] = useState(""),
    [choice, select] = useState("");
  const root = "/api/portal/curricula/" + student;
  useEffect(() => {
    const controller = new AbortController();
    fetch(root, { signal: controller.signal, cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted) fail("Não foi possível carregar a trilha. Confira sua conexão.");
      });
    return () => controller.abort();
  }, [root]);
  if (!data) return <p role="status">{error || "Carregando trilhas…"}</p>;
  const plans = data.plans.filter((p) => !discipline || (p.disciplineId === discipline && p.current));
  const plan = plans.find((p) => p.id === choice) ?? plans.find((p) => p.current) ?? plans[0];
  const items = plan?.modules.flatMap((m) => m.items) ?? [];
  const required = items.filter((i) => i.available && i.required);
  const done = required.filter((i) => i.viewed).length;
  const next = required.find((i) => !i.viewed) ?? items.find((i) => i.available && !i.viewed);
  async function open(p: Path, i: Item) {
    if (!data || !i.available) return;
    if (data.canRecord && !i.viewed) {
      const r = await fetch(root + "/" + p.id + "/" + i.id, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: "{}",
      }).catch(() => null);
      if (!r?.ok) {
        fail("Consulta não registrada. Atualize a trilha e tente novamente.");
        return;
      }
      set({
        ...data,
        plans: data.plans.map((a) =>
          a.id !== p.id
            ? a
            : {
                ...a,
                modules: a.modules.map((m) => ({
                  ...m,
                  items: m.items.map((x) => (x.id === i.id ? { ...x, viewed: true } : x)),
                })),
              },
        ),
      });
    }
    if (i.ref)
      location.assign(
        "/portal/alunos/" +
          student +
          "/biblioteca/?modalidade=" +
          p.disciplineId +
          "&" +
          (i.kind === "material" ? "material=" : "rotina=") +
          i.ref,
      );
  }
  const picker = plans.length > 1 && (
    <label className="portal-filter">
      Trilha
      <select value={plan?.id} onChange={(e) => select(e.target.value)}>
        {plans.map((p) => (
          <option value={p.id} key={p.id}>
            {p.title} · {p.level} · {p.current ? "Atual" : "Anterior"}
          </option>
        ))}
      </select>
    </label>
  );
  const study = (
    <section className="portal-card">
      <h3>Estudo dos materiais</h3>
      {discipline&&error&&<p role="alert">{error}</p>}
      {discipline&&next&&!next.ref&&<details><summary>{next.title}</summary><p>{next.notes}</p>
        {plan&&data.canRecord&&<button className="j-link" onClick={()=>void open(plan,next)}>Registrar consulta</button>}
      </details>}
      {discipline&&next?.ref&&plan&&<button type="button" className="j-link" onClick={()=>void open(plan,next)}>
        {next.kind==="routine"?"Ver rotina":"Continuar estudo"} · {next.title} →
      </button>}
      {required.length ? (
        <>
          <p>
            {done} de {required.length}{" "}
            {required.length === 1 ? "obrigatório consultado" : "obrigatórios consultados"}
          </p>
          <progress aria-label="Consulta de materiais" max={required.length} value={done} />
        </>
      ) : (
        <p>Sem materiais obrigatórios disponíveis.</p>
      )}
    </section>
  );
  if (discipline) {
    const skills = data.technical
      .filter((x) => x.disciplineId === discipline && (!plan || x.id === plan.id))
      .flatMap((x) => x.items);
    const mastered = skills.filter((i) => i.result === "Domínio confirmado").length;
    const mandatory = skills.filter((i) => i.required);
    return (
      <div className="curr-path">
        {picker}
        {study}
        <section className="portal-card">
          <h3>Domínio técnico</h3>
          {skills.length ? (
            <>
              <p>
                {mastered} de {skills.length} confirmados · {Math.round((mastered * 100) / skills.length)}%
              </p>
              <progress aria-label="Domínio técnico" max={skills.length} value={mastered} />
              <p>
                {mandatory.length}{" "}
                {mandatory.length === 1 ? "item obrigatório avaliável" : "itens obrigatórios avaliáveis"}
              </p>
              {["Não avaliado", "Em desenvolvimento", "Domínio confirmado"].map((label) => (
                <p key={label}>
                  {label} · {mandatory.filter((i) => i.result === label).length}
                </p>
              ))}
              {skills.map((i) => {
                const item = items.find((x) => x.id === i.id && x.available);
                return item ? (
                  <p key={i.id}>
                    <strong>{item.title}</strong> · {i.result}
                  </p>
                ) : null;
              })}
            </>
          ) : (
            <p>Ainda não há técnicas para avaliação.</p>
          )}
        </section>
        <p>A graduação depende da avaliação e aprovação do professor.</p>
      </div>
    );
  }
  return (
    <div className="curr-path">
      {error && <p role="alert">{error}</p>}
      <div className="curr-belts">
        {data.modalities?.map((m) => (
          <div key={m.id}>
            <strong>{m.name}</strong> ·{" "}
            {data.levels?.find((l) => l.current && l.disciplineId === m.id)?.name || "Sem faixa atual"}
            {!m.allowed && (
              <p>
                Trilha indisponível.{" "}
                <a href={`/portal/alunos/${student}/biblioteca/`}>Consultar acesso à biblioteca</a>
              </p>
            )}
          </div>
        ))}
      </div>
      {picker}
      {!plan ? (
        <p className="portal-empty">Nenhum currículo disponível para sua matrícula.</p>
      ) : (
        <>
          <header className="curr-head" style={{ borderColor: plan.color }}>
            <small>
              {plan.discipline} · {plan.level} · Versão {plan.version} · {items.length}{" "}
              {items.length === 1 ? "conteúdo" : "conteúdos"}
            </small>
            <h2>{plan.title}</h2>
            <p>{plan.description}</p>
            {plan.notes && <p>{plan.notes}</p>}
          </header>
          {study}
          {next && <a href={"#item-" + next.id}>Próximo conteúdo · {next.title} ↓</a>}
          {plan.modules.map((m, n) => (
            <section className="portal-card" key={n}>
              <p className="eyebrow">Módulo {n + 1}</p>
              <h3>{m.title}</h3>
              <p>{m.notes}</p>
              {m.items.map((i) => (
                <div className="curr-item" id={"item-" + i.id} key={i.id}>
                  {i.available ? (
                    <>
                      <div>
                        <small>
                          {i.required ? "Obrigatório" : "Complementar"}
                          {i.technical ? " · Avaliação técnica" : ""}
                          {i.viewed ? " · Consultado" : ""}
                        </small>
                        <h4>{i.title}</h4>
                        <p>{i.notes}</p>
                        {i.duration > 0 && (
                          <progress aria-label={"Vídeo " + i.title} max={i.duration} value={i.position} />
                        )}
                      </div>
                      {(i.ref || (data.canRecord && !i.viewed)) && (
                        <button className="button" onClick={() => void open(plan, i)}>
                          {i.ref
                            ? i.position > 0 && i.position < i.duration
                              ? "Continuar vídeo"
                              : "Abrir"
                            : "Registrar consulta"}
                        </button>
                      )}
                    </>
                  ) : (
                    <span>Conteúdo indisponível</span>
                  )}
                </div>
              ))}
            </section>
          ))}
          <p>
            Consultar materiais não confirma domínio técnico. A graduação depende da avaliação e aprovação do
            professor.
          </p>
        </>
      )}
    </div>
  );
}
