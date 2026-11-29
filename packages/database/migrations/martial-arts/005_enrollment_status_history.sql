CREATE TABLE platform.enrollment_status_history (
 organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), enrollment_id uuid NOT NULL,
 status text NOT NULL CHECK(status IN ('active','suspended','ended')),
 effective_at timestamptz NOT NULL DEFAULT now(), actor_id uuid NOT NULL,
 PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,enrollment_id) REFERENCES platform.enrollments(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX enrollment_status_history_lookup ON platform.enrollment_status_history (organization_id,enrollment_id,effective_at DESC,id DESC);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT ON platform.enrollment_status_history TO %I',runtime_name);
END $$;
