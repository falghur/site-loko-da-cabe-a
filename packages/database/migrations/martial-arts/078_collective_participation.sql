CREATE TABLE platform.collective_challenges(
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),title text NOT NULL,
 source text NOT NULL CHECK(source IN ('attendance','events','assessments','awards')),
 target integer NOT NULL CHECK(target>0),starts_on date NOT NULL,ends_on date NOT NULL CHECK(ends_on>=starts_on),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),archived_by uuid,archived_at timestamptz,
 PRIMARY KEY(organization_id,id)
);
CREATE TABLE platform.experience_feedback(
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),student_id uuid NOT NULL,
 announcement_id uuid,category text NOT NULL CHECK(category IN ('class','event','portal','suggestion','survey')),
 score integer CHECK(score BETWEEN 1 AND 5),message text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,reviewed_by uuid,
 PRIMARY KEY(organization_id,id),FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id),
 FOREIGN KEY(organization_id,announcement_id) REFERENCES platform.portal_announcements(organization_id,id),
 UNIQUE(organization_id,student_id,announcement_id)
);
ALTER TABLE platform.portal_announcements ADD COLUMN survey boolean NOT NULL DEFAULT false;
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.collective_challenges,platform.experience_feedback TO %I',role_name);
 EXECUTE format('GRANT UPDATE(archived_at,archived_by) ON platform.collective_challenges TO %I',role_name);
 EXECUTE format('GRANT UPDATE(reviewed_at,reviewed_by) ON platform.experience_feedback TO %I',role_name);
END $$;
