-- The access UUID belongs to Core. A renewed grant has its own history.
-- The first open month is immutable, including when no report existed yet.
CREATE TABLE platform.portal_period_reconciliations (
  organization_id uuid NOT NULL,
  recipient_user_id uuid NOT NULL,
  student_id uuid NOT NULL,
  access_id uuid NOT NULL,
  first_month date NOT NULL CHECK (extract(day FROM first_month) = 1),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,recipient_user_id,student_id,access_id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id)
);

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test'
  THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON platform.portal_period_reconciliations TO %I', runtime_name);
END $$;
