CREATE TABLE platform.attendance_policies (
  organization_id uuid PRIMARY KEY, enabled boolean NOT NULL,
  minutes_before integer NOT NULL CHECK(minutes_before BETWEEN 0 AND 1440),
  minutes_after integer NOT NULL CHECK(minutes_after BETWEEN 0 AND 1440),
  effective_at timestamptz NOT NULL DEFAULT now(), actor_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1
);
CREATE TABLE platform.attendance_windows (
  organization_id uuid NOT NULL, session_id uuid NOT NULL, session_revision integer NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(), closes_at timestamptz NOT NULL,
  closed_at timestamptz, policy_revision integer NOT NULL,
  PRIMARY KEY(organization_id,session_id,session_revision),
  FOREIGN KEY(organization_id,session_id) REFERENCES platform.class_sessions(organization_id,id)
);
CREATE TABLE platform.attendance_policy_history (
  organization_id uuid NOT NULL, revision integer NOT NULL, actor_id uuid NOT NULL,
  enabled boolean NOT NULL, minutes_before integer NOT NULL, minutes_after integer NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,revision)
);
ALTER TABLE platform.attendance_events ADD COLUMN source text CHECK(source IN ('portal','automatic'));
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.attendance_policies,platform.attendance_windows TO %I',runtime_name);
 EXECUTE format('GRANT SELECT,INSERT ON platform.attendance_policy_history TO %I',runtime_name);
END $$;
