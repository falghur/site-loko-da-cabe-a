export type VisitTimeRules = {
  weekdays: number[];
  openingTime: string;
  closingTime: string;
  noticeHours: number;
  advanceDays: number;
  blockedDates: string[];
  timezone: "America/Sao_Paulo";
};

const dayMs = 86_400_000;

export function visitDateBounds(rules: VisitTimeRules, now: number) {
  const format = new Intl.DateTimeFormat("sv-SE", { timeZone: rules.timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  return { min: format.format(now + rules.noticeHours * 3_600_000), max: format.format(now + rules.advanceDays * dayMs) };
}

export function visitTimesForDate(date: string, rules: VisitTimeRules, now: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || rules.blockedDates.includes(date)) return [];
  const noon = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(noon.getTime()) || noon.toISOString().slice(0, 10) !== date ||
    !rules.weekdays.includes(noon.getUTCDay() || 7)) return [];
  const earliest = now + rules.noticeHours * 3_600_000;
  const latest = now + rules.advanceDays * dayMs;
  const formatter = new Intl.DateTimeFormat("en", { timeZone: rules.timezone, timeZoneName: "longOffset" });
  const offset = formatter.formatToParts(noon).find(part => part.type === "timeZoneName")?.value.replace("GMT", "");
  if (!offset) return [];
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const times: { label: string; value: string }[] = [];
  // The API accepts any minute inside the configured window. Capacity is checked at confirmation.
  for (let minute = minutes(rules.openingTime); minute < minutes(rules.closingTime); minute++) {
    const label = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    const value = `${date}T${label}:00${offset}`;
    const instant = Date.parse(value);
    if (instant >= earliest && instant <= latest) times.push({ label, value });
  }
  return times;
}
