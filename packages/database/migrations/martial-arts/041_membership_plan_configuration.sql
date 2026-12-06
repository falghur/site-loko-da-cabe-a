ALTER TABLE platform.financial_plans
  ADD COLUMN target_audience text NOT NULL DEFAULT 'both'
    CHECK (target_audience IN ('adult', 'children', 'both')),
  ADD COLUMN available_for_enrollment boolean NOT NULL DEFAULT true,
  ADD COLUMN provision_key text
    CHECK (provision_key IS NULL OR length(btrim(provision_key)) BETWEEN 1 AND 120);

UPDATE platform.financial_plans
SET available_for_enrollment = active AND archived_at IS NULL;

ALTER TABLE platform.financial_plans
  ADD CONSTRAINT financial_plans_enrollment_availability
    CHECK (NOT available_for_enrollment OR (active AND archived_at IS NULL));

CREATE UNIQUE INDEX financial_plans_provision_key
  ON platform.financial_plans (organization_id, provision_key)
  WHERE provision_key IS NOT NULL;

ALTER TABLE platform.financial_plan_disciplines
  ADD COLUMN weekly_lessons integer
    CHECK (weekly_lessons IS NULL OR weekly_lessons > 0);

DO $$
DECLARE runtime_role text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT UPDATE ON platform.financial_plan_disciplines TO %I', runtime_role);
END $$;
