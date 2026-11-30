ALTER TABLE platform.financial_plans ADD COLUMN archived_at timestamptz;
ALTER TABLE platform.financial_plans ADD CONSTRAINT financial_plans_archived_inactive
  CHECK (archived_at IS NULL OR NOT active);

DO $$
DECLARE runtime_role text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT DELETE ON platform.financial_plans TO %I', runtime_role);
END $$;
