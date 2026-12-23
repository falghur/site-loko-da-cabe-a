CREATE TABLE platform.exam_clearances (
 organization_id uuid NOT NULL, enrollment_id uuid NOT NULL, event_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0), released boolean NOT NULL, actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,enrollment_id,event_id,revision),
 FOREIGN KEY(organization_id,enrollment_id) REFERENCES platform.enrollments(organization_id,id),
 FOREIGN KEY(organization_id,event_id) REFERENCES platform.progression_events(organization_id,id)
);
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.exam_clearances TO %I',role_name);
END $$;
