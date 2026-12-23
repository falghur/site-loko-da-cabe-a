import { sql } from '@platform/database';

export function percentage(attended:number,recorded:number) {
 return recorded ? Math.round(attended * 10_000 / recorded) / 100 : null;
}

export function creditObligations(organizationId:string,studentId:string|string[]){
 return sql`
  WITH school_clock AS (
   SELECT COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo') AS timezone
  ), candidates AS (
   SELECT a.student_id,
    CASE WHEN a.credit_kind='replacement' THEN targetClass.discipline_id ELSE actualClass.discipline_id END AS discipline_id,
    CASE WHEN a.credit_kind='replacement' THEN targetDiscipline.name ELSE actualDiscipline.name END AS "disciplineName",
    CASE WHEN a.credit_kind='replacement' THEN COALESCE(target.occurrence_date,target.session_date)
      ELSE COALESCE(actual.occurrence_date,actual.session_date) END AS "creditDate",
    a.status,a.credit_kind AS "creditKind",
    CASE WHEN a.credit_kind='replacement' THEN target.id ELSE actual.id END AS "obligationSessionId"
   FROM platform.attendance a
   JOIN platform.class_sessions actual ON actual.organization_id=a.organization_id AND actual.id=a.session_id
   JOIN platform.classes actualClass ON actualClass.organization_id=actual.organization_id AND actualClass.id=actual.class_id
   JOIN platform.disciplines actualDiscipline ON actualDiscipline.organization_id=actualClass.organization_id AND actualDiscipline.id=actualClass.discipline_id
   LEFT JOIN platform.class_sessions target ON target.organization_id=a.organization_id AND target.id=a.replaces_session_id
   LEFT JOIN platform.classes targetClass ON targetClass.organization_id=target.organization_id AND targetClass.id=target.class_id
   LEFT JOIN platform.disciplines targetDiscipline ON targetDiscipline.organization_id=targetClass.organization_id AND targetDiscipline.id=targetClass.discipline_id
   CROSS JOIN school_clock clock
   WHERE a.organization_id=${organizationId} AND ${typeof studentId==='string'?sql`a.student_id=${studentId}`:
     sql`a.student_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(studentId)}::jsonb)::uuid)`}
    AND actual.status<>'cancelled' AND (actual.session_date+actual.starts_at)<=(now() AT TIME ZONE clock.timezone)
    AND a.status IN ('present','late','absent')
    AND (
     (a.credit_kind='regular' AND (
      EXISTS (
       SELECT 1 FROM platform.enrollments e
       JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=actual.class_id
       JOIN platform.student_plan_enrollments link ON link.organization_id=e.organization_id AND link.enrollment_id=e.id
       JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
       JOIN platform.student_plan_class_slots slot ON slot.organization_id=sp.organization_id AND slot.student_plan_id=sp.id
        AND slot.discipline_id=e.discipline_id AND slot.class_id=actual.class_id
       WHERE e.organization_id=a.organization_id AND e.student_id=a.student_id AND e.discipline_id=actualClass.discipline_id
        AND e.start_date<=COALESCE(actual.occurrence_date,actual.session_date)
        AND (e.end_date IS NULL OR e.end_date>=COALESCE(actual.occurrence_date,actual.session_date))
        AND (ec.started_at AT TIME ZONE clock.timezone)::date<=COALESCE(actual.occurrence_date,actual.session_date)
        AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE clock.timezone)::date>=COALESCE(actual.occurrence_date,actual.session_date))
        AND sp.starts_on<=COALESCE(actual.occurrence_date,actual.session_date)
        AND (sp.ends_on IS NULL OR sp.ends_on>=COALESCE(actual.occurrence_date,actual.session_date))
        AND ((actual.source_weekly_session_id IS NOT NULL AND slot.weekly_session_id=actual.source_weekly_session_id)
          OR (actual.source_weekly_session_id IS NULL AND actual.occurrence_date IS NOT NULL
            AND slot.weekday=actual.occurrence_weekday AND slot.starts_at=actual.occurrence_starts_at AND slot.ends_at=actual.occurrence_ends_at))
        AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id
          AND h.enrollment_id=e.id AND h.effective_at<((COALESCE(actual.occurrence_date,actual.session_date)+1)::timestamp AT TIME ZONE clock.timezone)
          ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),e.status)='active'
      )
      OR EXISTS (
       SELECT 1 FROM platform.enrollments e
       JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=actual.class_id
       WHERE e.organization_id=a.organization_id AND e.student_id=a.student_id AND e.discipline_id=actualClass.discipline_id
        AND e.start_date<=COALESCE(actual.occurrence_date,actual.session_date)
        AND (e.end_date IS NULL OR e.end_date>=COALESCE(actual.occurrence_date,actual.session_date))
        AND (ec.started_at AT TIME ZONE clock.timezone)::date<=COALESCE(actual.occurrence_date,actual.session_date)
        AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE clock.timezone)::date>=COALESCE(actual.occurrence_date,actual.session_date))
        AND NOT EXISTS(SELECT 1 FROM platform.student_plan_enrollments link WHERE link.organization_id=e.organization_id AND link.enrollment_id=e.id)
        AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id
          AND h.enrollment_id=e.id AND h.effective_at<((COALESCE(actual.occurrence_date,actual.session_date)+1)::timestamp AT TIME ZONE clock.timezone)
          ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),e.status)='active'
      )
     ))
     OR (a.credit_kind='replacement' AND EXISTS (
      SELECT 1 FROM platform.attendance missed
      JOIN platform.class_sessions original ON original.organization_id=missed.organization_id AND original.id=missed.session_id AND original.status<>'cancelled'
      JOIN platform.classes originalClass ON originalClass.organization_id=original.organization_id AND originalClass.id=original.class_id
      JOIN platform.enrollments e ON e.organization_id=missed.organization_id AND e.student_id=missed.student_id AND e.discipline_id=originalClass.discipline_id
      JOIN platform.student_plan_enrollments link ON link.organization_id=e.organization_id AND link.enrollment_id=e.id
      JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
      JOIN platform.student_plan_class_slots slot ON slot.organization_id=sp.organization_id AND slot.student_plan_id=sp.id
        AND slot.discipline_id=e.discipline_id AND slot.class_id=original.class_id
      WHERE missed.organization_id=a.organization_id AND missed.student_id=a.student_id
       AND missed.session_id=a.replaces_session_id AND missed.credit_kind='regular' AND missed.status IN ('absent','excused')
       AND COALESCE(original.occurrence_date,original.session_date) BETWEEN sp.starts_on AND COALESCE(sp.ends_on,'infinity'::date)
       AND ((original.source_weekly_session_id IS NOT NULL AND slot.weekly_session_id=original.source_weekly_session_id)
        OR (original.source_weekly_session_id IS NULL AND original.occurrence_date IS NOT NULL
          AND slot.weekday=original.occurrence_weekday AND slot.starts_at=original.occurrence_starts_at AND slot.ends_at=original.occurrence_ends_at))
       AND actual.session_date>original.session_date
      )
     )
    )
  ), obligations AS (
   SELECT DISTINCT ON (student_id,"obligationSessionId") "obligationSessionId",student_id,discipline_id,"disciplineName","creditDate",status
   FROM candidates c
   WHERE NOT (c."creditKind"='regular' AND EXISTS (
    SELECT 1 FROM platform.attendance replacement JOIN platform.class_sessions replacementSession
      ON replacementSession.organization_id=replacement.organization_id AND replacementSession.id=replacement.session_id
    WHERE replacement.organization_id=${organizationId} AND replacement.student_id=c.student_id
      AND replacement.replaces_session_id=c."obligationSessionId" AND replacement.credit_kind='replacement'
      AND replacement.status IN ('present','late','absent') AND replacementSession.status<>'cancelled'
      AND (replacementSession.session_date+replacementSession.starts_at)<=(now() AT TIME ZONE (SELECT timezone FROM school_clock))
   ))
   ORDER BY student_id,"obligationSessionId",CASE WHEN "creditKind"='replacement' THEN 0 ELSE 1 END
  )
 `;
}

export function attendanceSummaryQuery(organizationId:string,studentId:string){
 return sql`${creditObligations(organizationId,studentId)}
  SELECT discipline_id AS "disciplineId","disciplineName",count(*)::int AS recorded,
   count(*) FILTER (WHERE status IN ('present','late'))::int AS attended,
   count(*) FILTER (WHERE "creditDate">=date_trunc('month',now() AT TIME ZONE (SELECT timezone FROM school_clock))::date)::int AS "monthlyRecorded",
   count(*) FILTER (WHERE "creditDate">=date_trunc('month',now() AT TIME ZONE (SELECT timezone FROM school_clock))::date AND status IN ('present','late'))::int AS "monthlyAttended"
  FROM obligations GROUP BY discipline_id,"disciplineName" ORDER BY "disciplineName",discipline_id
 `;
}
