CREATE TABLE platform.study_list (
 organization_id uuid NOT NULL, student_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('material','routine')),
 resource_id uuid NOT NULL, saved boolean NOT NULL DEFAULT false, visited_at timestamptz,
 PRIMARY KEY(organization_id,student_id,kind,resource_id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id)
);
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.study_list TO %I',role_name);
END $$;
