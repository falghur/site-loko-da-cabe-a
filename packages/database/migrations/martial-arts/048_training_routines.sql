CREATE TABLE platform.training_routines (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all','adult','child')),
  estimated_minutes integer CHECK (estimated_minutes BETWEEN 1 AND 1440),
  weekly_frequency integer CHECK (weekly_frequency BETWEEN 1 AND 14),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','archived')),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  published_at timestamptz,
  PRIMARY KEY (organization_id,id),
  CHECK ((state='published')=(published_at IS NOT NULL))
);
CREATE INDEX training_routines_visible ON platform.training_routines(organization_id,state,display_order,id);

CREATE TABLE platform.training_routine_targets (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  routine_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  graduation_id uuid NOT NULL,
  class_id uuid,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,routine_id) REFERENCES platform.training_routines(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id,graduation_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX training_routine_targets_unique
  ON platform.training_routine_targets(organization_id,routine_id,discipline_id,graduation_id,COALESCE(class_id,'00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX training_routine_targets_lookup ON platform.training_routine_targets(organization_id,discipline_id,graduation_id,class_id,routine_id);

CREATE TABLE platform.training_routine_exercises (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  routine_id uuid NOT NULL,
  display_order integer NOT NULL CHECK (display_order BETWEEN 0 AND 499),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  instructions text NOT NULL CHECK (length(btrim(instructions)) BETWEEN 1 AND 4000),
  sets integer CHECK (sets BETWEEN 1 AND 100),
  repetitions integer CHECK (repetitions BETWEEN 1 AND 10000),
  duration_seconds integer CHECK (duration_seconds BETWEEN 1 AND 86400),
  rest_seconds integer CHECK (rest_seconds BETWEEN 0 AND 86400),
  referenced_material_id uuid,
  supervision text NOT NULL CHECK (supervision IN ('independent','guardian','instructor','theoretical')),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,routine_id,display_order),
  FOREIGN KEY (organization_id,routine_id) REFERENCES platform.training_routines(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,referenced_material_id) REFERENCES platform.training_materials(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX training_routine_exercises_order ON platform.training_routine_exercises(organization_id,routine_id,display_order,id);

CREATE TABLE platform.training_sessions (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  routine_id uuid NOT NULL,
  student_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  routine_revision integer NOT NULL CHECK (routine_revision > 0),
  routine_snapshot jsonb NOT NULL CHECK (jsonb_typeof(routine_snapshot)='object'),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,routine_id) REFERENCES platform.training_routines(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX training_sessions_one_active
  ON platform.training_sessions(organization_id,student_id,routine_id,discipline_id) WHERE completed_at IS NULL;
CREATE INDEX training_sessions_history ON platform.training_sessions(organization_id,student_id,discipline_id,started_at DESC,id);

CREATE TABLE platform.training_session_exercises (
  organization_id uuid NOT NULL,
  session_id uuid NOT NULL,
  exercise_id uuid NOT NULL,
  display_order integer NOT NULL CHECK (display_order BETWEEN 0 AND 499),
  exercise_snapshot jsonb NOT NULL CHECK (jsonb_typeof(exercise_snapshot)='object'),
  completed_at timestamptz,
  completed_by uuid,
  PRIMARY KEY (organization_id,session_id,exercise_id),
  UNIQUE (organization_id,session_id,display_order),
  FOREIGN KEY (organization_id,session_id) REFERENCES platform.training_sessions(organization_id,id) ON DELETE CASCADE,
  CHECK ((completed_at IS NULL)=(completed_by IS NULL))
);
CREATE INDEX training_session_exercises_order ON platform.training_session_exercises(organization_id,session_id,display_order);

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON platform.training_routines,platform.training_routine_targets,platform.training_routine_exercises,platform.training_sessions,platform.training_session_exercises TO %I',runtime_name);
END $$;
