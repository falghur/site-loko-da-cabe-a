CREATE TABLE platform.announcement_contact_actions (
 organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 announcement_id uuid NOT NULL, revision integer NOT NULL,student_id uuid NOT NULL,actor_id uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,announcement_id) REFERENCES platform.portal_announcements(organization_id,id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id)
);
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.announcement_contact_actions TO %I',runtime_name);
END $$;
