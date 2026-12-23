import { percentage } from "../attendance/credit-query.js";

export type Membership = {
  start: string;
  end: string | null;
  status: string;
  history: { day: string; status: string }[];
};
export type Credit = { id: string; day: string; attended: boolean };
export type Milestone = { id: string; day: string; kind: string; label: string; discipline: string | null };
const serial = (day: string) => Date.parse(day + "T00:00:00Z") / 86400000;
const civil = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);

// Inclusive school dates. Status on the last instant of the local day matches attendance.
export function practice(memberships: Membership[], today: string) {
  const periods: { start: number; end: number }[] = [];
  let known = true;
  for (const m of memberships) {
    if (m.start > today) continue;
    const end = serial(m.end && m.end < today ? m.end : today);
    const history = m.history.filter((h) => h.day <= today);
    const first = history[0];
    let status =
      first?.day && first.day <= m.start
        ? first.status
        : first?.status === "active" || (!first && (m.status === "active" || (m.end && m.status === "ended")))
          ? "active"
          : null;
    if (
      (m.status === "ended" && !history.some((h) => h.status === "active")) ||
      !status ||
      (!m.end && m.status === "ended" && history.at(-1)?.status !== "ended")
    )
      known = false;
    let start = serial(m.start);
    for (const change of history) {
      const day = serial(change.day);
      if (day > end) break;
      if (status === "active" && day > start) periods.push({ start, end: day - 1 });
      status = change.status;
      start = Math.max(start, day);
    }
    if (status === "active" && start <= end) periods.push({ start, end });
    if (history.length && !m.end && status !== m.status) known = false;
  }
  const merged: typeof periods = [];
  for (const part of periods.sort((a, b) => a.start - b.start)) {
    const prev = merged.at(-1);
    if (prev && prev.end + 1 >= part.start) prev.end = Math.max(prev.end, part.end);
    else merged.push({ ...part });
  }
  const start =
    memberships
      .map((m) => m.start)
      .filter((s) => s <= today)
      .sort()[0] ?? null;
  const active = (from: string, to: string) =>
    !known || !start
      ? null
      : merged.reduce(
          (sum, p) => sum + Math.max(0, Math.min(serial(to), p.end) - Math.max(serial(from), p.start) + 1),
          0,
        );
  return {
    start,
    active,
    periods: known ? merged.map((p) => ({ start: civil(p.start), end: civil(p.end) })) : null,
    elapsed: start ? serial(today) - serial(start) + 1 : null,
    days: start ? active(start, today) : null,
  };
}

export function frequency(rows: Credit[]) {
  const attended = rows.filter((r) => r.attended).length;
  return { attended, recorded: rows.length, percent: percentage(attended, rows.length) };
}

export type Rule = {
  classes: number | null;
  frequency: number | null;
  proximity: number | null;
  interruptions: "include" | "exclude" | null;
  technical: string;
  routines: boolean;
  curriculum: boolean;
  finalReview: boolean;
  revision: number;
};
export type Rank = {
  name: string | null;
  since: string | null;
  event: string | null;
  official: boolean;
  next: string | null;
  months: number | null;
  due: string | null;
  criteria: string | null;
  minimum: number | null;
};
export function progress(
  today: string,
  rank: Rank,
  rule: Rule | null,
  period: ReturnType<typeof practice>,
  credits: Credit[],
) {
  const since = rank.since && rank.since <= today ? rank.since : null;
  const stats = frequency(credits.filter((c) => since && c.day >= since));
  const elapsed = since ? serial(today) - serial(since) : null;
  const active = since ? period.active(since, civil(serial(today) - 1)) : null;
  const interrupted = active === null || active !== elapsed;
  const days =
    !interrupted || rule?.interruptions === "include"
      ? elapsed
      : rule?.interruptions === "exclude"
        ? active
        : null;
  const items: { label: string; unit: string; value: number | null; target: number; status: string }[] = [];
  function add(label: string, unit: string, value: number | null, target: number | null | undefined) {
    if (target)
      items.push({
        label,
        unit,
        value,
        target,
        status: value === null ? "unknown" : value >= target ? "met" : value ? "progress" : "pending",
      });
  }
  const duration = rank.due && since ? serial(rank.due) - serial(since) : null;
  add("Permanência", "dias", days, duration);
  add("Presenças", "aulas", stats.recorded ? stats.attended : null, rule?.classes ?? rank.minimum);
  add("Frequência", "%", stats.percent, rule?.frequency);
  const review = [
    rule?.curriculum && "Currículo obrigatório",
    rule?.routines && "Rotinas marciais",
    rule?.technical,
    rank.criteria,
    rule?.finalReview && "Avaliação final",
  ].filter((s): s is string => !!s);
  const state =
    !since || items.some((i) => i.status === "unknown")
      ? "unknown"
      : !items.length
        ? "unset"
        : items.every((i) => i.status === "met")
          ? "met"
          : "pending";
  const near = !!(
    duration &&
    days !== null &&
    rule?.proximity &&
    days < duration &&
    duration - days <= rule.proximity
  );
  return {
    items,
    state,
    near,
    review,
    stats,
    elapsed,
    policy: rule?.interruptions ?? null,
    uncertain: !!duration && days === null,
    months: rank.months,
  };
}

export function milestonesFor(credits: Credit[], facts: Milestone[], discipline: string) {
  const events = facts.filter((f) => f.discipline === discipline);
  const first = credits.find((c) => c.attended);
  if (first)
    events.push({
      id: first.id,
      kind: "Presença",
      day: first.day,
      label: "Primeira presença contabilizada",
      discipline,
    });
  return events.sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
}

// Periods use the school calendar in sortable YYYY-MM or YYYY form.
// Only the initial reconciliation may go back before the coverage boundary.
export function noticePeriods(periods: Set<string>, open: string, since: string, initial: boolean) {
  const closed = [...periods]
    .filter((period) => period < open)
    .sort()
    .reverse();
  return closed.map((period, index) => ({
    period,
    recover: period >= since || (initial && index === 0),
  }));
}

export function summaries(today: string, credits: Credit[], facts: Milestone[], size: 4 | 7) {
  const closed = (day: string) => day.slice(0, size) < today.slice(0, size);
  const periods = new Map<string, { calls: Credit[]; events: Milestone[] }>();
  function bucket(day: string) {
    const key = day.slice(0, size);
    if (!periods.has(key)) periods.set(key, { calls: [], events: [] });
    return periods.get(key)!;
  }
  for (const c of credits) if (closed(c.day)) bucket(c.day).calls.push(c);
  for (const fact of facts) if (closed(fact.day) && fact.kind !== "Presença") bucket(fact.day).events.push(fact);
  return [...periods]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([period, { calls, events }]) => {
      const counts = new Map<string, number>();
      for (const call of calls)
        if (call.attended) {
          const month = call.day.slice(5, 7);
          counts.set(month, (counts.get(month) ?? 0) + 1);
        }
      const best = Math.max(0, ...counts.values());
      const peaks = [...counts].filter(([, n]) => n === best).map(([month]) => month);
      return { period, ...frequency(calls), best, peaks, events };
    });
}
