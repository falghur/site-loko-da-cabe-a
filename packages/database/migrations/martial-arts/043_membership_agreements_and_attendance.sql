ALTER TABLE platform.classes
  ADD CONSTRAINT classes_scope_id_discipline_unique
    UNIQUE (organization_id, id, discipline_id);

ALTER TABLE platform.student_plans
  ADD CONSTRAINT student_plans_scope_id_student_unique
    UNIQUE (organization_id, id, student_id);

ALTER TABLE platform.enrollments
  ADD CONSTRAINT enrollments_scope_id_student_discipline_unique
    UNIQUE (organization_id, id, student_id, discipline_id);

CREATE TABLE platform.student_plan_modalities (
  organization_id uuid NOT NULL,
  student_plan_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  discipline_name text NOT NULL CHECK (length(btrim(discipline_name)) BETWEEN 1 AND 150),
  weekly_lessons integer NOT NULL CHECK (weekly_lessons > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, student_plan_id, discipline_id),
  FOREIGN KEY (organization_id, student_plan_id)
    REFERENCES platform.student_plans (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, discipline_id)
    REFERENCES platform.disciplines (organization_id, id) ON DELETE RESTRICT
);

CREATE TABLE platform.student_plan_enrollments (
  organization_id uuid NOT NULL,
  student_plan_id uuid NOT NULL,
  enrollment_id uuid NOT NULL,
  student_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, student_plan_id, enrollment_id),
  FOREIGN KEY (organization_id, student_plan_id, student_id)
    REFERENCES platform.student_plans (organization_id, id, student_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, enrollment_id, student_id, discipline_id)
    REFERENCES platform.enrollments (organization_id, id, student_id, discipline_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, student_plan_id, discipline_id)
    REFERENCES platform.student_plan_modalities (organization_id, student_plan_id, discipline_id) ON DELETE RESTRICT
);

CREATE INDEX student_plan_enrollments_enrollment
  ON platform.student_plan_enrollments (organization_id, enrollment_id, student_plan_id);

CREATE TABLE platform.student_plan_class_slots (
  organization_id uuid NOT NULL,
  student_plan_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  weekly_session_id uuid NOT NULL,
  class_id uuid NOT NULL,
  class_name_snapshot text NOT NULL CHECK (length(btrim(class_name_snapshot)) BETWEEN 1 AND 120),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, student_plan_id, weekly_session_id),
  FOREIGN KEY (organization_id, student_plan_id, discipline_id)
    REFERENCES platform.student_plan_modalities (organization_id, student_plan_id, discipline_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, class_id, discipline_id)
    REFERENCES platform.classes (organization_id, id, discipline_id) ON DELETE RESTRICT,
  CHECK (starts_at < ends_at)
);

CREATE INDEX student_plan_class_slots_schedule
  ON platform.student_plan_class_slots (organization_id, weekly_session_id, student_plan_id);

ALTER TABLE platform.attendance
  ADD COLUMN credit_kind text NOT NULL DEFAULT 'regular'
    CHECK (credit_kind IN ('regular', 'extra', 'replacement')),
  ADD COLUMN replaces_session_id uuid,
  ADD CONSTRAINT attendance_replacement_target_fk
    FOREIGN KEY (organization_id, replaces_session_id)
    REFERENCES platform.class_sessions (organization_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT attendance_replacement_shape
    CHECK ((credit_kind = 'replacement') = (replaces_session_id IS NOT NULL));

CREATE UNIQUE INDEX attendance_replacement_once
  ON platform.attendance (organization_id, student_id, replaces_session_id)
  WHERE replaces_session_id IS NOT NULL;

ALTER TABLE platform.attendance_events
  ADD COLUMN previous_credit_kind text NOT NULL DEFAULT 'regular'
    CHECK (previous_credit_kind IN ('regular', 'extra', 'replacement')),
  ADD COLUMN new_credit_kind text NOT NULL DEFAULT 'regular'
    CHECK (new_credit_kind IN ('regular', 'extra', 'replacement')),
  ADD COLUMN previous_replaces_session_id uuid,
  ADD COLUMN new_replaces_session_id uuid;

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON platform.student_plan_modalities, platform.student_plan_enrollments, platform.student_plan_class_slots TO %I', runtime_name);
END $$;
