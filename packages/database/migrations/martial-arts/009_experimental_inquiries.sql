CREATE TABLE platform.experimental_inquiries (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 150),
 phone text NOT NULL CHECK(phone ~ '^\+[1-9][0-9]{7,14}$'),email text CHECK(length(email)<=254),discipline_id uuid,class_id uuid,
 preferred_date date,preferred_schedule text CHECK(length(preferred_schedule)<=300),message text CHECK(length(message)<=2000),
 guardian_name text CHECK(length(guardian_name)<=150),guardian_phone text CHECK(guardian_phone IS NULL OR guardian_phone ~ '^\+[1-9][0-9]{7,14}$'),
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','scheduled','attended','no_show','converted','closed')),
 scheduled_at timestamptz,observations text CHECK(length(observations)<=4000),student_id uuid,enrollment_id uuid,
 submission_key uuid NOT NULL,revision integer NOT NULL DEFAULT 1 CHECK(revision>0),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id),UNIQUE(organization_id,submission_key),
 FOREIGN KEY(organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,enrollment_id) REFERENCES platform.enrollments(organization_id,id) ON DELETE RESTRICT,
 CHECK((guardian_name IS NULL)=(guardian_phone IS NULL))
);
CREATE INDEX experimental_inquiries_recent ON platform.experimental_inquiries(organization_id,status,created_at DESC,id);
CREATE TABLE platform.experimental_inquiry_limits (
 organization_id uuid NOT NULL,contact_hash text NOT NULL CHECK(contact_hash ~ '^[a-f0-9]{64}$'),window_started timestamptz NOT NULL,attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 100),PRIMARY KEY(organization_id,contact_hash)
);
CREATE INDEX experimental_inquiry_limits_expiry ON platform.experimental_inquiry_limits(window_started);
CREATE TABLE platform.experimental_inquiry_events (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),inquiry_id uuid NOT NULL,actor_id uuid,event_type text NOT NULL,revision integer NOT NULL CHECK(revision>0),created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id),FOREIGN KEY(organization_id,inquiry_id) REFERENCES platform.experimental_inquiries(organization_id,id) ON DELETE RESTRICT
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.experimental_inquiries TO %I',runtime_name);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON platform.experimental_inquiry_limits TO %I',runtime_name);
 EXECUTE format('GRANT SELECT,INSERT ON platform.experimental_inquiry_events TO %I',runtime_name);
END $$;
