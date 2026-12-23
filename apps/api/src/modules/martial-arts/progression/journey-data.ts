import { sql } from "@platform/database";
import type { MartialTransaction } from "../database-types.js";
import { creditObligations } from "../attendance/credit-query.js";
import { beltTenure } from "./tenure.js";
import {
  milestonesFor,
  noticePeriods,
  summaries,
  type Milestone,
  practice,
  progress,
  type Credit,
  type Rule,
  type Rank,
  type Membership,
} from "./journey.js";

type Db = Pick<MartialTransaction, "execute">;
type Identity = { student: string; discipline: string };
export const ruleFields = sql`revision,classes,frequency,interruptions,proximity,curriculum,routines,technical,final_review AS "finalReview"`;

export async function installed(db: Db) {
  const {
    rows: [check],
  } = await db.execute(sql`SELECT to_regclass('platform.journey_rules') IS NOT NULL AS ok`);
  return check.ok === true;
}

// Batch by student, never by lesson. Retain the student key in the credit query.
export async function journeys(db: Db, org: string, students: string[]) {
  if (!students.length) return [];
  const ids = sql`(SELECT jsonb_array_elements_text(${JSON.stringify([...new Set(students)])}::jsonb)::uuid)`;
  const enabled = await installed(db);
  const [{ rows: ranks }, { rows: credits }, { rows: enrollments }] = await Promise.all([
    db.execute<Identity & { today: string; title: string; rank: Rank; rule: Rule | null; adult: boolean }>(sql`
      WITH links AS (
        SELECT student_id,discipline_id FROM platform.enrollments WHERE organization_id=${org} AND student_id IN ${ids}
        UNION SELECT student_id,discipline_id FROM platform.progression_current WHERE organization_id=${org} AND student_id IN ${ids}
      )
      SELECT s.id student,d.id discipline,d.name title,today::text,
        coalesce(s.date_of_birth<=(today-interval '18 years')::date,false) adult,
        jsonb_build_object('name',level.name,'since',event.promotion_date,'event',event.id,
          'official',level.official_position IS NOT NULL,'next',successor.name,
          'months',timeline.tenure->'months','due',due,'criteria',level.criteria,'minimum',level.minimum_attendance) rank,
        ${
          enabled
            ? sql`(SELECT to_jsonb(r) FROM (SELECT ${ruleFields} FROM platform.journey_rules
          WHERE organization_id=d.organization_id AND level_id=level.id AND discipline_id=d.id ORDER BY revision DESC LIMIT 1) r)`
            : sql`NULL`
        } AS rule
      FROM links k JOIN platform.disciplines d ON d.organization_id=${org} AND d.id=k.discipline_id
      JOIN platform.students s ON s.organization_id=d.organization_id AND s.id=k.student_id
      LEFT JOIN platform.progression_current pc ON pc.organization_id=d.organization_id AND pc.discipline_id=d.id AND pc.student_id=s.id
      LEFT JOIN platform.progression_levels level ON level.organization_id=d.organization_id AND level.discipline_id=d.id AND level.id=pc.level_id
      LEFT JOIN platform.progression_events event ON event.organization_id=d.organization_id AND event.id=pc.event_id
        AND event.student_id=s.id AND event.discipline_id=d.id AND event.new_level_id=level.id
      ${beltTenure}
      ORDER BY d.name,d.id`),
    db.execute<Identity & Credit>(sql`${creditObligations(org, students)}
      SELECT student_id student,discipline_id discipline,"obligationSessionId" id,"creditDate"::text AS day,
      status IN ('present','late') attended FROM obligations
      WHERE "creditDate"<=(now() AT TIME ZONE (SELECT timezone FROM school_clock))::date ORDER BY "creditDate","obligationSessionId"`),
    db.execute<
      Identity & Membership
    >(sql`SELECT e.student_id student,e.discipline_id discipline,e.start_date::text AS start,
      e.end_date::text AS "end",e.status,
      coalesce((SELECT jsonb_agg(jsonb_build_object('status',h.status,'day',(h.effective_at AT TIME ZONE
        coalesce(clock.timezone,'America/Sao_Paulo'))::date) ORDER BY h.effective_at,h.id)
        FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id AND h.effective_at<=now()),'[]') AS history
      FROM platform.enrollments e LEFT JOIN platform.school_settings clock ON clock.organization_id=e.organization_id
      WHERE e.organization_id=${org} AND e.student_id IN ${ids}`),
  ]);
  const grouped = new Map<string, Credit[]>();
  for (const credit of credits) {
    const key = credit.student + credit.discipline;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(credit);
  }
  return ranks.map(({ student, discipline, today, title, rule, rank, adult }) => {
    const period = practice(
      enrollments.filter((e) => e.student === student && e.discipline === discipline),
      today,
    );
    const records = grouped.get(student + discipline) ?? [];
    return {
      student,
      discipline,
      today,
      title,
      rank,
      adult,
      period,
      records,
      enabled,
      objective: progress(today, rank, rule, period, records),
    };
  });
}

async function factsFor(db: Db, org: string, student: string) {
  const { rows } = await db.execute<Milestone>(sql`WITH clock AS (
    SELECT coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo') AS zone
  ), facts(id,discipline,day,kind,label) AS (
    SELECT e.id,e.discipline_id,e.start_date,'Matrícula',d.name
    FROM platform.enrollments e JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id
    WHERE e.organization_id=${org} AND e.student_id=${student}
    UNION ALL SELECT p.id,p.discipline_id,p.promotion_date,CASE p.event_type WHEN 'initial' THEN 'Registro inicial'
      WHEN 'correction' THEN 'Correção' ELSE CASE WHEN l.official_position IS NOT NULL THEN 'Graduação' ELSE 'Registro de nível' END END,
      l.name||CASE WHEN l.official_position IS NULL THEN ' · sem vínculo oficial' ELSE '' END
    FROM platform.progression_events p JOIN platform.progression_levels l ON l.organization_id=p.organization_id
      AND l.discipline_id=p.discipline_id AND l.id=p.new_level_id
    WHERE p.organization_id=${org} AND p.student_id=${student}
    UNION ALL SELECT x.id,x.discipline_id,x.exam_date,'Exame',CASE p.result WHEN 'approved' THEN 'Aprovado' ELSE 'Não aprovado' END
    FROM platform.exam_participants p JOIN platform.graduation_exams x ON x.organization_id=p.organization_id AND x.id=p.exam_id
    WHERE p.organization_id=${org} AND p.student_id=${student} AND p.result IN ('approved','not_approved')
    UNION ALL SELECT e.id,e.discipline_id,(e.starts_at AT TIME ZONE zone)::date,'Evento',e.name
    FROM platform.school_event_registrations r JOIN platform.school_events e ON e.organization_id=r.organization_id AND e.id=r.event_id CROSS JOIN clock
    WHERE r.organization_id=${org} AND r.student_id=${student} AND r.status='confirmed' AND r.attendance_status='present'
      AND e.state IN ('published','completed') AND e.starts_at<=now()
    UNION ALL SELECT id,(definition_snapshot->>'disciplineId')::uuid,awarded_on,'Conquista',definition_snapshot->>'name'
    FROM platform.student_achievement_awards WHERE organization_id=${org} AND student_id=${student} AND NOT revoked
  ) SELECT id,discipline,day::text,kind,label FROM facts CROSS JOIN clock
    WHERE day<=(now() AT TIME ZONE zone)::date ORDER BY day DESC,id`);
  return rows;
}

export async function journal(
  db: Db,
  org: string,
  student: string,
  paths: Awaited<ReturnType<typeof journeys>>,
  permissions?: string[],
) {
  const admin = !!permissions;
  const facts = (await factsFor(db, org, student)).filter(
    (f) =>
      !permissions ||
      ((f.kind !== "Exame" || permissions.includes("martial_arts.exams.read")) &&
        (f.kind !== "Evento" || permissions.includes("martial_arts.events.read"))),
  );
  const notes = paths[0]?.enabled
    ? (
        await db.execute<{ discipline: string }>(sql`SELECT f.id,f.discipline_id discipline,
    f.recorded_on::text AS day,f.strengths,f.development,f.guidance,f.shared,
    f.context->>'level' AS level,f.context->'percent' AS percent,
    (SELECT name FROM platform.instructors WHERE organization_id=f.organization_id AND platform_user_id=f.actor_id LIMIT 1) AS teacher
    ${admin ? sql`,f.actor_id AS actor` : sql``}
    FROM platform.journey_feedback f WHERE f.organization_id=${org} AND f.student_id=${student} AND (${admin} OR f.shared)
    ORDER BY f.recorded_at DESC,f.id`)
      ).rows
    : [];
  const tracks = paths.map(({ discipline, title, rank, objective, period, records, enabled, today }) => {
    const timeline = milestonesFor(records, facts, discipline);
    return {
      discipline,
      title,
      rank,
      objective,
      enabled,
      start: period.start,
      days: period.days,
      elapsed: period.elapsed,
      periods: period.periods,
      feedback: notes.filter((n) => n.discipline === discipline),
      timeline,
      months: summaries(today, records, timeline, 7),
      years: summaries(today, records, timeline, 4),
    };
  });
  const global = facts.filter((f) => !f.discipline);
  return {
    tracks,
    canExport: !admin && paths[0]?.adult === true,
    global: admin ? [] : global,
    years:
      !admin && paths.length
        ? summaries(
            paths[0].today,
            paths.flatMap((p) => p.records),
            facts,
            4,
          )
        : [],
  };
}

export type PeriodGrant = { accessId: string; grantedAt: string };

// A notification can prove a past reconciliation, but its reporting period
// is not an access date. Never import evidence from a previous grant.
export async function periodNotices(
  db: MartialTransaction,
  org: string,
  student: string,
  user: string,
  grant: PeriodGrant,
) {
  const {
    rows: [clock],
  } = await db.execute<{
    today: string;
    installed: boolean;
    enabled: boolean;
    prior: string[];
    evidence: string | null;
  }>(sql`WITH clock AS (
    SELECT coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),
      'America/Sao_Paulo') AS zone
  ), prior AS (
    SELECT source_key,created_at FROM platform.portal_notifications
    WHERE organization_id=${org} AND student_id=${student} AND recipient_user_id=${user}
      AND (source_key LIKE 'academic:year:%' OR source_key LIKE 'academic:month:%')
  )
  SELECT (now() AT TIME ZONE zone)::date::text AS today,
    to_regclass('platform.journey_rules') IS NOT NULL AS installed,
    to_regclass('platform.portal_period_reconciliations') IS NOT NULL AS enabled,
    ARRAY(SELECT source_key FROM prior) AS prior,
    (SELECT to_char(min(created_at) AT TIME ZONE zone,'YYYY-MM') FROM prior
     WHERE created_at >= ${grant.grantedAt}::timestamptz) AS evidence FROM clock`);
  const keys: string[] = [];
  const missing: { key: string; title: string; message: string; href: string }[] = [];
  if (!clock.installed) return { keys, missing };

  const month = clock.today.slice(0, 7);
  let first = true;
  let since = clock.evidence ?? month;
  if (clock.enabled) {
    // Same transaction as notification insertion. The unique key serializes
    // concurrent first visits. Re-read the winning row after a conflict.
    const created = await db.execute(sql`INSERT INTO platform.portal_period_reconciliations
      (organization_id,recipient_user_id,student_id,access_id,first_month)
      VALUES (${org},${user},${student},${grant.accessId},${since + "-01"}::date)
      ON CONFLICT DO NOTHING RETURNING first_month`);
    first = created.rows.length > 0;
    if (!first) {
      const {
        rows: [row],
      } = await db.execute<{ since: string }>(sql`SELECT to_char(first_month,'YYYY-MM') AS since
        FROM platform.portal_period_reconciliations WHERE organization_id=${org} AND recipient_user_id=${user}
          AND student_id=${student} AND access_id=${grant.accessId}`);
      since = row.since;
    }
  }
  const href = `/portal/alunos/${student}/progresso/`;
  const { rows: periods } = await db.execute<{
    discipline: string;
    day: string;
  }>(sql`${creditObligations(org, student)}
      SELECT DISTINCT discipline_id AS discipline,to_char("creditDate",'YYYY-MM') AS day
      FROM obligations WHERE "creditDate"<date_trunc('month',${clock.today}::date)`);
  const facts = await factsFor(db, org, student);
  const { rows: tracks } = await db.execute<{
    id: string;
    name: string;
  }>(sql`SELECT id,name FROM platform.disciplines d WHERE organization_id=${org}
      AND (EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=d.organization_id
        AND e.discipline_id=d.id AND e.student_id=${student})
        OR EXISTS(SELECT 1 FROM platform.progression_current p WHERE p.organization_id=d.organization_id
        AND p.discipline_id=d.id AND p.student_id=${student}))`);
  const prior = new Set(clock.prior);
  const sources = [...periods, ...facts];
  const years = new Set<string>();
  const months = new Map<string, Set<string>>();
  for (const source of sources) {
    years.add(source.day.slice(0, 4));
    if (!source.discipline) continue;
    const series = months.get(source.discipline) ?? new Set<string>();
    series.add(source.day.slice(0, 7));
    months.set(source.discipline, series);
  }

  // Revisit the open-ended range on every read, including late corrections.
  // Keys already saved remain visible only while the report is eligible.
  function series(periods: Set<string>, discipline?: { id: string; name: string }) {
    const length = discipline ? 7 : 4;
    const candidates = noticePeriods(periods, month.slice(0, length), since.slice(0, length), first);
    for (const { period, recover } of candidates) {
      const key = discipline ? "academic:month:" + period + ":" + discipline.id : "academic:year:" + period;
      keys.push(key);
      if (!recover || prior.has(key)) continue;
      missing.push({
        key,
        title: discipline ? "Resumo de " + period.split("-").reverse().join("/") : "Retrospectiva de " + period,
        message: discipline
          ? discipline.name + " · Confira o mês encerrado."
          : "Relembre os registros da sua jornada.",
        href: href + "?resumo=" + period + (discipline ? "&modalidade=" + discipline.id : ""),
      });
    }
  }
  if (tracks.length) series(years);
  for (const track of tracks) series(months.get(track.id) ?? new Set(), track);
  return { keys, missing };
}
