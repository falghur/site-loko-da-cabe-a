CREATE TABLE platform.students (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 150),
  preferred_name text CHECK (preferred_name IS NULL OR length(preferred_name) <= 150),
  date_of_birth date NOT NULL, phone text CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254), enrollment_date date,
  emergency_contact text CHECK (emergency_contact IS NULL OR length(emergency_contact) <= 300),
  observations text CHECK (observations IS NULL OR length(observations) <= 4000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','suspended','former')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);
CREATE INDEX students_search ON platform.students (organization_id,status,full_name,id);
CREATE TABLE platform.guardians (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 150),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);
CREATE TABLE platform.student_guardians (
  organization_id uuid NOT NULL, student_id uuid NOT NULL, guardian_id uuid NOT NULL,
  relationship text NOT NULL CHECK (length(btrim(relationship)) BETWEEN 1 AND 100),
  authorized_contact boolean NOT NULL DEFAULT false,
  PRIMARY KEY (organization_id,student_id,guardian_id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,guardian_id) REFERENCES platform.guardians(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.classes (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), discipline_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120), min_age integer CHECK (min_age BETWEEN 0 AND 130),
  max_age integer CHECK (max_age BETWEEN 0 AND 130), experience_level text CHECK (length(experience_level) <= 120),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000), location text CHECK (length(location) <= 300),
  active boolean NOT NULL DEFAULT true, public_schedule boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id), FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
  CHECK (min_age IS NULL OR max_age IS NULL OR min_age <= max_age)
);
CREATE TABLE platform.class_instructors (
  organization_id uuid NOT NULL, class_id uuid NOT NULL, instructor_id uuid NOT NULL,
  PRIMARY KEY (organization_id,class_id,instructor_id),
  FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,instructor_id) REFERENCES platform.instructors(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.class_weekly_sessions (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), class_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6), starts_at time NOT NULL, ends_at time NOT NULL,
  PRIMARY KEY (organization_id,id), FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT,
  CHECK (starts_at < ends_at), UNIQUE (organization_id,class_id,weekday,starts_at)
);
CREATE INDEX class_sessions_schedule ON platform.class_weekly_sessions (organization_id,weekday,starts_at);
CREATE TABLE platform.student_events (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), actor_id uuid NOT NULL,
  resource_type text NOT NULL, resource_id uuid NOT NULL, event_type text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.students, platform.guardians, platform.classes TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.student_guardians, platform.class_instructors, platform.class_weekly_sessions TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.student_events TO %I',runtime_name);
END $$;
