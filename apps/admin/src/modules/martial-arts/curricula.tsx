import {useTrainingFilter} from "./context";
import { Board } from "./curriculum-board";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Modal } from "../../components/modal";
import { Button, Input, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolTabs } from "./school-ui";
import "./curricula.css";

type Item = {
  id: string;
  kind: string;
  ref: string | null;
  title: string;
  notes: string;
  technical: boolean;
  required: boolean;
};
type Unit = { title: string; notes: string; items: Item[] };
type Draft = {
  id?: string;
  revision?: number;
  disciplineId: string;
  levelId: string;
  audience: string;
  classes: string[];
  document: { title: string; description: string; notes: string; modules: Unit[] };
};
export type Plan = Draft & {
  id: string;
  version: number;
  state: string;
  discipline: string;
  level: string;
  color: string;
};
type Option = { id: string; name: string; disciplineId: string };
export type Catalog = {
  global: boolean;
  plans: Plan[];
  classes: Option[];
  levels: Option[];
  disciplines: Option[];
  refs: { id: string; title: string; kind: string; targets: { disciplineId: string }[] }[];
};
const states: Record<string, string> = {
  draft: "Rascunho",
  published: "Publicado",
  archived: "Arquivado",
  withdrawn: "Retirado",
};
const audiences: Record<string, string> = { all: "Todos", child: "Infantil", adult: "Adulto" };
export async function request<T>(url: string, csrf: string, body?: unknown): Promise<T> {
  const r = await adminRequest(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify(body),
        }
      : {},
  );
  const value = await r.json();
  if (!r.ok) throw new Error(value.erro || value.message || "Confira os dados e suas permissões.");
  return value;
}
function order<T>(values: T[], index: number, delta: number) {
  const [value] = values.splice(index, 1);
  if (delta) values.splice(index + delta, 0, value!);
}
function Ordering({ i, size, move }: { i: number; size: number; move: (d: number) => void }) {
  return (
    <div className="school-action-row">
      <Button aria-label="Mover para cima" disabled={!i} onClick={() => move(-1)}>
        ↑
      </Button>
      <Button aria-label="Mover para baixo" disabled={i === size - 1} onClick={() => move(1)}>
        ↓
      </Button>
      <Button onClick={() => move(0)}>Remover</Button>
    </div>
  );
}
function count(n: number, label: string) {
  return n + " " + label + (n === 1 ? "" : "s");
}
function Preview({ plan }: { plan: Draft }) {
  return (
    <div className="curr-flow">
      <h2>{plan.document.title}</h2>
      <p>{plan.document.description}</p>
      <p>{plan.document.notes}</p>
      {plan.document.modules.map((m, n) => (
        <section className="school-panel" key={n}>
          <h3>
            {n + 1}. {m.title}
          </h3>
          <p>{m.notes}</p>
          {m.items.map((i) => (
            <div key={i.id}>
              <strong>{i.title}</strong> · {i.required ? "Obrigatório" : "Complementar"}
              {i.technical ? " · Avaliação técnica" : ""}
              <p>{i.notes}</p>
            </div>
          ))}
        </section>
      ))}
      <small>A disponibilidade de cada arquivo depende do acesso individual do aluno.</small>
    </div>
  );
}
export function CurriculaPage({ org, user }: { org: Organization; user: Identity }) {
  const url = "/admin/martial-arts/" + org.id + "/curricula";
  const query = useQuery({
    queryKey: [org.id, user.id, "curricula"],
    queryFn: () => request<Catalog>(url, user.csrf),
  });
  const [archive, inspect] = useState<Plan>();
  const log = useQuery({
    queryKey: [url, user.id, archive?.id],
    enabled: !!archive,
    gcTime: 0,
    queryFn: () =>
      request<
        Array<{
          id: string;
          name: string;
          technique: string;
          result: string;
          feedback: string;
          internal: string;
          date: string;
          correction: boolean;
        }>
      >(url + "/assessment/history/" + archive?.id, user.csrf),
  });
  const [draft, set] = useState<Draft>(),
    [preview, show] = useState<Draft>(),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false);
  const [search, find] = useState(""),
    [tab, select] = useState(
      new URLSearchParams(location.search).get("aba") === "exames" &&
        org.permissions.includes("martial_arts.exams.read") &&
        org.permissions.includes("martial_arts.graduation.manage")
        ? "exam"
        : new URLSearchParams(location.search).has("turma") && org.permissions.includes("martial_arts.graduation.manage") ? "technical":"plans",
    );
  const filter=useTrainingFilter();
  const data = query.data;
  if (!data)
    return (
      <p role="status">{query.isError ? "Não foi possível abrir os currículos." : "Carregando currículos…"}</p>
    );
  function edit(fn: (p: Draft) => void) {
    if (draft) {
      const copy = structuredClone(draft);
      fn(copy);
      set(copy);
    }
  }
  async function save(action: string, p: Draft) {
    wait(true);
    tell("");
    try {
      const { id } = await request<{ id: string }>(url, user.csrf, {
        action,
        id: p.id,
        revision: p.revision,
        data: action === "save" ? p : undefined,
      });
      const result = await query.refetch();
      set(["version", "copy"].includes(action) ? result.data?.plans.find((x) => x.id === id) : undefined);
      tell("Currículo atualizado.");
    } catch (e) {
      tell(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      wait(false);
    }
  }
  const tabs = [
    { id: new URLSearchParams(location.search).has("turma") && org.permissions.includes("martial_arts.graduation.manage") ? "technical":"plans", label: "Currículos" },
    { id: "history", label: "Versões anteriores" },
  ];
  if (org.permissions.includes("martial_arts.graduation.manage"))
    tabs.push({ id: "technical", label: "Avaliação técnica" });
  if (tabs.length > 2 && org.permissions.includes("martial_arts.exams.read"))
    tabs.push({ id: "exam", label: "Preparação para exames" });
  const plans = data.plans.filter((p) => filter.match(p.disciplineId,p.levelId) && (tab === "history") === ["archived", "withdrawn"].includes(p.state));
  return (
    <main className="school-page curr-flow">
      <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
      <PageHeading
        title="Currículos"
        description="Organize as trilhas de aprendizagem por modalidade e faixa."
        actions={
          tab === "plans" && (
            <Button
              className="primary"
              onClick={() => {
                tell("");
                set({
                  disciplineId: "",
                  levelId: "",
                  classes: [],
                  audience: "all",
                  document: { title: "", description: "", notes: "", modules: [] },
                });
              }}
            >
              Novo currículo
            </Button>
          )
        }
      />
      {(tab==="plans"||tab==="history")&&filter.controls(data.disciplines,data.levels)}<SchoolTabs
        label="Currículos e acompanhamento"
        idPrefix="curricula"
        items={tabs}
        active={tab}
        onChange={(next) => { tell(""); select(next); }}
      />
      {(tab === "technical" || tab === "exam") && (
        <section role="tabpanel" id={"curricula-panel-" + tab} aria-labelledby={"curricula-tab-" + tab}>
          <Board
            key={tab}
            user={user.id}
            canOpen={org.permissions.includes("martial_arts.students.read")}
            canRelease={org.permissions.includes("martial_arts.exams.manage")}
            data={data}
            url={url}
            csrf={user.csrf}
            exam={tab === "exam"}
          />
        </section>
      )}
      {!draft && notice && <p role="status">{notice}</p>}
      {["plans", "history"].includes(tab) && (
        <section
          id={"curricula-panel-" + tab}
          className="curr-flow curr-list"
          role="tabpanel"
          aria-labelledby={"curricula-tab-" + tab}
        >
          {!plans.length && <p className="school-panel">Nenhum currículo nesta seção.</p>}
          {plans.map((p) => (
            <article className="school-panel curr-flow" key={p.id}>
              <small>
                {p.discipline} · {p.level} · {audiences[p.audience]} · Versão {p.version} · {states[p.state]}
              </small>
              <h2 style={{ borderInlineStart: "5px solid " + p.color, paddingInlineStart: 12 }}>
                {p.document.title}
              </h2>
              <p>
                {count(p.document.modules.length, "módulo")} ·{" "}
                {count(p.document.modules.flatMap((m) => m.items).length, "conteúdo")}
              </p>
              <div className="school-action-row">
                <Button onClick={() => show(p)}>Prévia</Button>
                {tabs.length > 2 && p.state !== "draft" && (
                  <Button onClick={() => inspect(p)}>Histórico técnico</Button>
                )}
                {p.state === "draft" && (
                  <Button
                    onClick={() => {
                      tell("");
                      set(p);
                    }}
                  >
                    Editar
                  </Button>
                )}
                {[
                  "copy",
                  "version",
                  ...(["draft", "withdrawn"].includes(p.state) ? ["publish"] : []),
                  ...(p.state === "published" ? ["withdraw"] : []),
                  ...(p.state !== "archived" ? ["archive"] : []),
                ].map((a) => (
                  <Button key={a} disabled={busy} onClick={() => void save(a, p)}>
                    {
                      {
                        copy: "Duplicar",
                        version: "Nova versão",
                        publish: "Publicar",
                        withdraw: "Despublicar",
                        archive: "Arquivar",
                      }[a]
                    }
                  </Button>
                ))}
              </div>
            </article>
          ))}
        </section>
      )}
      {draft && !preview && (
        <Modal drawer title="Editar currículo" busy={busy} close={() => set(undefined)}>
          <div className="curr-flow">
            <label>
              Título
              <Input
                value={draft.document.title}
                onChange={(e) => edit((p) => (p.document.title = e.target.value))}
              />
            </label>
            <label>
              Modalidade
              <Select
                value={draft.disciplineId}
                onChange={(e) =>
                  edit((p) => {
                    p.disciplineId = e.target.value;
                    p.levelId = "";
                    p.classes = [];
                  })
                }
              >
                <option value="">Selecione</option>
                {data.disciplines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Graduação oficial
              <Select value={draft.levelId} onChange={(e) => edit((p) => (p.levelId = e.target.value))}>
                <option value="">Selecione</option>
                {data.levels
                  .filter((l) => l.disciplineId === draft.disciplineId)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </Select>
            </label>
            <label>
              Público
              <Select value={draft.audience} onChange={(e) => edit((p) => (p.audience = e.target.value))}>
                {Object.entries(audiences).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <details>
              <summary>Turmas · {draft.classes.length || (data.global ? "Todas" : "Selecione")}</summary>
              {data.classes
                .filter((c) => c.disciplineId === draft.disciplineId)
                .map((c) => (
                  <label key={c.id} className="school-check-label">
                    <input
                      type="checkbox"
                      checked={draft.classes.includes(c.id)}
                      onChange={(e) =>
                        edit(
                          (p) =>
                            (p.classes = e.target.checked
                              ? [...p.classes, c.id]
                              : p.classes.filter((x) => x !== c.id)),
                        )
                      }
                    />
                    {c.name}
                  </label>
                ))}
            </details>
            <label>
              Descrição
              <Textarea
                value={draft.document.description}
                onChange={(e) => edit((p) => (p.document.description = e.target.value))}
              />
            </label>
            <label>
              Orientações
              <Textarea
                value={draft.document.notes}
                onChange={(e) => edit((p) => (p.document.notes = e.target.value))}
              />
            </label>
            {draft.document.modules.map((m, n) => {
              const change = (fn: (unit: Unit) => void) => edit((p) => fn(p.document.modules[n]!));
              return (
                <details key={n} className="school-panel" open>
                  <summary>
                    {n + 1}. {m.title || "Novo módulo"}
                  </summary>
                  <div className="curr-flow">
                    <Ordering
                      i={n}
                      size={draft.document.modules.length}
                      move={(d) => edit((p) => order(p.document.modules, n, d))}
                    />
                    <label>
                      Nome do módulo
                      <Input value={m.title} onChange={(e) => change((x) => (x.title = e.target.value))} />
                    </label>
                    <label>
                      Instruções
                      <Textarea value={m.notes} onChange={(e) => change((x) => (x.notes = e.target.value))} />
                    </label>
                    {m.items.map((i, j) => {
                      const patch = (v: Partial<Item>) => change((x) => Object.assign(x.items[j]!, v));
                      return (
                        <details key={i.id} open>
                          <summary>{i.title || "Novo conteúdo"}</summary>
                          <div className="curr-flow">
                            <Ordering
                              i={j}
                              size={m.items.length}
                              move={(d) => change((x) => order(x.items, j, d))}
                            />
                            <label>
                              Buscar na biblioteca
                              <Input type="search" value={search} onChange={(e) => find(e.target.value)} />
                            </label>
                            <label>
                              Conteúdo
                              <Select
                                value={i.ref ?? ""}
                                onChange={(e) => {
                                  const ref = data.refs.find((r) => r.id === e.target.value);
                                  patch({
                                    kind: ref?.kind ?? "text",
                                    ref: ref?.id ?? null,
                                    title: ref?.title ?? i.title,
                                  });
                                }}
                              >
                                <option value="">Instrução textual</option>
                                {data.refs
                                  .filter(
                                    (r) =>
                                      r.id === i.ref ||
                                      (r.targets.some((t) => t.disciplineId === draft.disciplineId) &&
                                        r.title.toLowerCase().includes(search.toLowerCase())),
                                  )
                                  .map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.kind === "routine" ? "Rotina" : "Material"} · {r.title}
                                    </option>
                                  ))}
                              </Select>
                            </label>
                            <label>
                              Título do item
                              <Input value={i.title} onChange={(e) => patch({ title: e.target.value })} />
                            </label>
                            <label>
                              Orientação
                              <Textarea value={i.notes} onChange={(e) => patch({ notes: e.target.value })} />
                            </label>
                            <label className="school-check-label">
                              <input
                                type="checkbox"
                                checked={i.required}
                                onChange={(e) => patch({ required: e.target.checked })}
                              />
                              Obrigatório
                            </label>
                            <label className="school-check-label">
                              <input
                                type="checkbox"
                                checked={i.technical}
                                onChange={(e) => patch({ technical: e.target.checked })}
                              />
                              Avaliação técnica
                            </label>
                          </div>
                        </details>
                      );
                    })}
                    <Button
                      onClick={() =>
                        change((x) =>
                          x.items.push({
                            id: crypto.randomUUID(),
                            kind: "text",
                            ref: null,
                            title: "",
                            notes: "",
                            required: true,
                            technical: false,
                          }),
                        )
                      }
                    >
                      Adicionar conteúdo
                    </Button>
                  </div>
                </details>
              );
            })}
            <Button onClick={() => edit((p) => p.document.modules.push({ title: "", notes: "", items: [] }))}>
              Adicionar módulo
            </Button>
            {notice && <p role="alert">{notice}</p>}
            <div className="school-action-row">
              <Button onClick={() => show(draft)}>Prévia</Button>
              <Button className="primary" disabled={busy} onClick={() => void save("save", draft)}>
                Salvar rascunho
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {archive && (
        <Modal drawer title={"Histórico técnico · v" + archive.version} close={() => inspect(undefined)}>
          <div className="curr-flow">
            {log.isError ? (
              <p role="alert">Histórico indisponível.</p>
            ) : log.isPending ? (
              <p>Consultando…</p>
            ) : !log.data.length ? (
              <p>Não há avaliações nesta versão.</p>
            ) : (
              log.data.map((r) => (
                <article key={r.id} className="school-panel curr-flow">
                  <strong>
                    {r.name} · {r.technique}
                  </strong>
                  <span>
                    {r.date.split("-").reverse().join("/")} · {r.result}
                    {r.correction ? " · Correção" : ""}
                  </span>
                  <p>{r.feedback}</p>
                  {r.internal && (
                    <details>
                      <summary>Observação interna</summary>
                      {r.internal}
                    </details>
                  )}
                </article>
              ))
            )}
          </div>
        </Modal>
      )}
      {preview && (
        <Modal title="Prévia do aluno" close={() => show(undefined)}>
          <Preview plan={preview} />
        </Modal>
      )}
    </main>
  );
}
