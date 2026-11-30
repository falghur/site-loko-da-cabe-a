CREATE TABLE platform.charge_period_history (
  organization_id uuid NOT NULL,
  student_plan_id uuid NOT NULL,
  period_start date NOT NULL CHECK (extract(day FROM period_start) = 1),
  charge_id uuid NOT NULL,
  PRIMARY KEY (organization_id, student_plan_id, period_start),
  FOREIGN KEY (organization_id, student_plan_id) REFERENCES platform.student_plans (organization_id, id),
  FOREIGN KEY (organization_id, charge_id) REFERENCES platform.charges (organization_id, id)
);
DO $$
DECLARE runtime_role text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON platform.charge_period_history TO %I', runtime_role);
END $$;
