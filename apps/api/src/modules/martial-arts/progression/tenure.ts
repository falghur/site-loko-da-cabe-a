import { sql } from "@platform/database";

// Both queries use the current event, the discipline and the school's civil day.
// PostgreSQL clamps calendar-month additions to the last day of the target month.
export const beltTenure = sql`
  LEFT JOIN platform.school_settings school_clock ON school_clock.organization_id=d.organization_id
  LEFT JOIN platform.progression_levels successor ON successor.organization_id=d.organization_id
    AND successor.discipline_id=d.id AND successor.official_position=level.official_position+1
  CROSS JOIN LATERAL (
    SELECT (now() AT TIME ZONE coalesce(school_clock.timezone,'America/Sao_Paulo'))::date AS today,
      CASE WHEN successor.id IS NOT NULL THEN
        (event.promotion_date + make_interval(months => level.minimum_months))::date END AS due
  ) clock_dates
  CROSS JOIN LATERAL (
    SELECT jsonb_build_object(
      'status', CASE
        WHEN event.promotion_date IS NULL THEN 'missing'
        WHEN level.official_position IS NULL THEN 'review'
        WHEN successor.id IS NULL THEN 'maximum'
        WHEN today >= due THEN 'ready' ELSE 'training' END,
      'next', successor.name, 'months', CASE WHEN successor.id IS NOT NULL THEN level.minimum_months END,
      'due', due, 'elapsed', CASE WHEN event.promotion_date IS NOT NULL THEN greatest(0,today-event.promotion_date) END,
      'remaining', CASE WHEN due IS NOT NULL THEN greatest(0,due-today) END,
      'percent', CASE WHEN due IS NOT NULL THEN least(100,greatest(0,
        floor(100.0*(today-event.promotion_date)/nullif(due-event.promotion_date,0))))::int END
    ) AS tenure
  ) timeline
`;
