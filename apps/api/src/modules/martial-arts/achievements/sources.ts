import { sql } from "@platform/database";
import type { DatabaseService } from "../../../core/database/database.service.js";
import { attendanceSummaryQuery } from "../attendance/credit-query.js";

export async function officialAchievementSources(database: DatabaseService, org: string, student: string) {
  const db = database.connections.martialArts.db;
  const [{ rows: attendance }, { rows: enrollments }, { rows: graduations }] = await Promise.all([
    db.execute<{ disciplineId: string; attended: number }>(attendanceSummaryQuery(org, student)),
    db.execute<{ disciplineId: string; practiceDays: number; active: boolean }>(sql`
      WITH clock AS (
        SELECT (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings
          WHERE organization_id=${org}),'America/Sao_Paulo'))::date AS today
      ), days AS (
        SELECT e.discipline_id, day::date AS day
        FROM platform.enrollments e CROSS JOIN clock
        CROSS JOIN LATERAL generate_series(e.start_date,
          LEAST(COALESCE(e.end_date,clock.today),clock.today),interval '1 day') day
        WHERE e.organization_id=${org} AND e.student_id=${student}
          AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h
            WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id
              AND (h.effective_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=e.organization_id),'America/Sao_Paulo'))::date<=day::date ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),
            CASE WHEN e.status='suspended' THEN 'suspended' ELSE 'active' END)='active'
      ), duration AS (
        SELECT discipline_id,count(DISTINCT day)::int AS practice_days FROM days GROUP BY discipline_id
      )
      SELECT d.id AS "disciplineId",COALESCE(duration.practice_days,0)::int AS "practiceDays",
        EXISTS(SELECT 1 FROM platform.enrollments e CROSS JOIN clock
          WHERE e.organization_id=d.organization_id AND e.student_id=${student} AND e.discipline_id=d.id
            AND e.status='active' AND e.start_date<=clock.today AND (e.end_date IS NULL OR e.end_date>=clock.today)) AS active
      FROM platform.disciplines d LEFT JOIN duration ON duration.discipline_id=d.id
      WHERE d.organization_id=${org}`),
    db.execute<{ disciplineId: string; milestones: number }>(sql`
      SELECT discipline_id AS "disciplineId",count(DISTINCT new_level_id)::int AS milestones
      FROM platform.progression_events WHERE organization_id=${org} AND student_id=${student}
        AND event_type IN ('initial','promotion')
      GROUP BY discipline_id`),
  ]);
  return { attendance, enrollments, graduations };
}
