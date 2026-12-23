import { test } from "node:test";
import assert from "node:assert/strict";
import {
  practice,
  progress,
  summaries,
  milestonesFor,
  noticePeriods,
  frequency,
} from "../src/modules/martial-arts/progression/journey.ts";
import { ruleInput, feedbackInput } from "../src/modules/martial-arts/progression/journey-management.ts";

const day = "2028-03-01",
  start = "2028-01-31";
const rank = { since: start, months: 1, due: "2028-02-29" };
const active = { start, end: null, status: "active", history: [{ day: start, status: "active" }] };
const period = practice([active], day);
const rule = {
  revision: 0,
  classes: 1,
  frequency: 75,
  interruptions: null,
  proximity: null,
  technical: "Teste",
  routines: true,
  curriculum: true,
  finalReview: true,
};
const records = [
  { id: "a", day: "2028-02-01", attended: true },
  { id: "b", day: "2028-02-05", attended: false },
];

test("união de vínculos sobrepostos e retorno", () => {
  const p = practice(
    [
      { ...active, end: "2028-02-04", status: "ended" },
      { ...active, start: "2028-02-02", end: "2028-02-06", status: "ended" },
      { ...active, start: "2028-02-11" },
    ],
    day,
  );
  assert.equal(p.days, 27);
  assert.equal(p.elapsed, 31);
  assert.equal(p.periods.length, 2);
  assert.equal(p.active("2028-02-05", "2028-02-13"), 5);
  assert.equal(practice([], day).days, null);
  assert.equal(practice([{ start, end: "2028-02-04", status: "ended", history: [] }], day).days, null);
  assert.equal(practice([{ ...active, status: "suspended" }], day).days, null);
});
test("afastamento sem política não qualifica, modos explícitos e proximidade", () => {
  const p = practice(
    [
      {
        ...active,
        history: [
          { day: start, status: "active" },
          { day: "2028-02-02", status: "suspended" },
          { day: "2028-02-08", status: "active" },
        ],
      },
    ],
    day,
  );
  assert.equal(p.days, 25);
  assert.equal(progress(day, rank, null, p, records).state, "unknown");
  const calc = (interruptions, proximity) =>
    progress(day, rank, { ...rule, interruptions, proximity }, p, records.slice(0, 1));
  assert.equal(calc("exclude", null).near, false);
  assert.equal(calc("exclude", 4).near, false);
  assert.equal(calc("exclude", 5).near, true);
  assert.equal(calc("exclude", 5).state, "pending");
  assert.equal(calc("include").state, "met");
});
test("ausência de dados, ausência registrada e reavaliação após correção", () => {
  const calc = (rows) => progress(day, rank, rule, period, rows);
  assert.equal(calc([]).state, "unknown");
  assert.equal(calc([]).stats.percent, null);
  assert.equal(calc([records[1]]).stats.percent, 0);
  assert.equal(calc(records).state, "pending");
  assert.equal(calc(records).review.length, 4);
  const fixed = records.map((c) => ({ ...c, attended: true }));
  assert.equal(calc(fixed).state, "met");
  assert.deepEqual(calc(fixed), calc(fixed));
  assert.equal(progress(day, { ...rank, since: "2028-02-03" }, rule, period, fixed).stats.attended, 1);
});
test("nível sem regras não gera pendência ou técnica automática", () => {
  const base = progress(day, { since: start }, null, period, records);
  assert.equal(base.state, "unset");
  assert.deepEqual(base.items, []);
  assert.deepEqual(base.review, []);
  assert.equal(progress(day, { since: null }, rule, period, records).state, "unknown");
  assert.equal(progress(day, { since: start, minimum: 3 }, null, period, records).items[0].target, 3);
  assert.equal(frequency(records).percent, 50);
});
test("escopo da linha do tempo, ordem e consistência da primeira presença", () => {
  const event = { kind: "Exame", day: "2028-02-03", id: "x", discipline: "A" };
  const facts = [event, { ...event, id: "y", discipline: "B" }];
  const list = milestonesFor(records, facts, "A");
  assert.deepEqual(
    list.map((f) => f.id),
    ["x", "a"],
  );
  assert.deepEqual(list, milestonesFor(records, facts, "A"));
  assert.equal(milestonesFor([], facts, "A").length, 1);
});
test("virada anual civil, correções, empates e meses sem chamadas", () => {
  const facts = [{ day: "2028-01-01", kind: "Evento" }];
  const calls = [...records, { id: "c", day: "2028-03-02", attended: true }];
  assert.equal(summaries("2028-12-31", calls, facts, 4).length, 0);
  assert.equal(summaries(day, calls, facts, 7).length, 2);
  assert.equal(summaries(day, calls, facts, 7)[1].percent, null);
  const years = summaries("2029-01-01", calls, facts, 4);
  assert.equal(years[0].percent, 66.67);
  assert.deepEqual(years[0].peaks, ["02", "03"]);
  assert.deepEqual(years, summaries("2030-01-01", calls, facts, 4));
  assert.equal(summaries("2029-01-01", calls.slice(1), facts, 4)[0].percent, 50);
  assert.deepEqual(summaries(day, [], [], 7), []);
});
test("contratos recusam atribuição de autoria, nota e limites inválidos", () => {
  assert(ruleInput.safeParse(rule).success);
  for (const changes of [
    { frequency: 101 },
    { frequency: 0 },
    { proximity: 0 },
    { classes: -1 },
    { actor: "a" },
  ])
    assert(!ruleInput.safeParse({ ...rule, ...changes }).success);
  const entry = { discipline: crypto.randomUUID(), strengths: "", development: "", guidance: "", shared: false };
  assert(!feedbackInput.safeParse(entry).success);
  assert(feedbackInput.safeParse({ ...entry, guidance: "Teste" }).success);
  assert(!feedbackInput.safeParse({ ...entry, guidance: "Teste", score: 10 }).success);
});

test("primeira reconciliação só avisa o último período elegível de cada série", () => {
  const months = new Set(["2031-02", "2031-12", "2031-10", "2032-01"]);
  assert.deepEqual(noticePeriods(months, "2031-12", "2031-12", true), [
    { period: "2031-10", recover: true },
    { period: "2031-02", recover: false },
  ]);
  assert.deepEqual(noticePeriods(new Set(), "2031", "2031", true), []);
  assert.deepEqual(noticePeriods(new Set(["2027", "2031"]), "2031", "2031", true), [
    { period: "2027", recover: true },
  ]);
});

test("retorno inclui correções e lacunas mesmo sem aviso na série, excluindo períodos abertos", () => {
  const months = new Set(["2028-09", "2028-10", "2028-10", "2028-12"]);
  assert.deepEqual(noticePeriods(months, "2028-12", "2028-10", false), [
    { period: "2028-10", recover: true },
    { period: "2028-09", recover: false },
  ]);
  assert.deepEqual(noticePeriods(new Set(["1995", "2028", "2030"]), "2030", "1995", false), [
    { period: "2028", recover: true },
    { period: "1995", recover: true },
  ]);
});
