CREATE TABLE platform.enrollments (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), student_id uuid NOT NULL, discipline_id uuid NOT NULL,
  start_date date NOT NULL, end_date date, status text NOT NULL CHECK (status IN ('active','suspended','ended')),
  observations text CHECK (observations IS NULL OR length(observations)<=4000), revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id), FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
  CHECK (end_date IS NULL OR end_date>=start_date), CHECK (status <> 'ended' OR end_date IS NOT NULL)
);
CREATE UNIQUE INDEX enrollments_one_open ON platform.enrollments (organization_id,student_id,discipline_id) WHERE status IN ('active','suspended');
CREATE INDEX enrollments_student ON platform.enrollments (organization_id,student_id,created_at DESC);
CREATE TABLE platform.enrollment_classes (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), enrollment_id uuid NOT NULL, class_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
  PRIMARY KEY (organization_id,id), FOREIGN KEY (organization_id,enrollment_id) REFERENCES platform.enrollments(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT,
  CHECK (ended_at IS NULL OR ended_at>=started_at)
);
CREATE UNIQUE INDEX enrollment_class_open ON platform.enrollment_classes (organization_id,enrollment_id,class_id) WHERE ended_at IS NULL;
CREATE INDEX enrollment_class_capacity ON platform.enrollment_classes (organization_id,class_id) WHERE ended_at IS NULL;
CREATE TABLE platform.class_sessions (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), class_id uuid NOT NULL,
  session_date date NOT NULL, starts_at time NOT NULL, ends_at time NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled','rescheduled')),
  substitute_instructor_id uuid, note text CHECK (length(note)<=1000), revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  PRIMARY KEY (organization_id,id), FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,substitute_instructor_id) REFERENCES platform.instructors(organization_id,id) ON DELETE RESTRICT,
  UNIQUE (organization_id,class_id,session_date,starts_at), CHECK (starts_at<ends_at)
);
CREATE TABLE platform.attendance (
  organization_id uuid NOT NULL, session_id uuid NOT NULL, student_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('present','absent','excused','late')),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0), updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
  PRIMARY KEY (organization_id,session_id,student_id),
  FOREIGN KEY (organization_id,session_id) REFERENCES platform.class_sessions(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.attendance_events (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), session_id uuid NOT NULL, student_id uuid NOT NULL,
  actor_id uuid NOT NULL, previous_status text, new_status text NOT NULL, revision integer NOT NULL CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id), FOREIGN KEY (organization_id,session_id,student_id) REFERENCES platform.attendance(organization_id,session_id,student_id) ON DELETE RESTRICT
);
CREATE INDEX attendance_student ON platform.attendance (organization_id,student_id,session_id);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.enrollments, platform.enrollment_classes, platform.class_sessions, platform.attendance TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.attendance_events TO %I',runtime_name);
END $$;
