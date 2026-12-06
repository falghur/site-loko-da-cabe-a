CREATE TABLE platform.academic_assessment_templates (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  discipline_id uuid NOT NULL,
  class_id uuid,
  level_id uuid,
  audience text NOT NULL CHECK (audience IN ('adult', 'child')),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(description) <= 2000),
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria) = 'array'),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, discipline_id, id),
  FOREIGN KEY (organization_id, discipline_id) REFERENCES platform.disciplines (organization_id, id),
  FOREIGN KEY (organization_id, class_id) REFERENCES platform.classes (organization_id, id),
  FOREIGN KEY (organization_id, discipline_id, level_id)
    REFERENCES platform.progression_levels (organization_id, discipline_id, id)
);

CREATE TABLE platform.student_assessments (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  level_id uuid NOT NULL,
  template_id uuid NOT NULL,
  assessed_on date NOT NULL,
  template_snapshot jsonb NOT NULL CHECK (jsonb_typeof(template_snapshot) = 'object'),
  results jsonb NOT NULL CHECK (jsonb_typeof(results) = 'object'),
  feedback text NOT NULL CHECK (length(feedback) <= 8000),
  internal_notes text NOT NULL CHECK (length(internal_notes) <= 8000),
  published boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, student_id) REFERENCES platform.students (organization_id, id),
  FOREIGN KEY (organization_id, discipline_id, level_id)
    REFERENCES platform.progression_levels (organization_id, discipline_id, id),
  FOREIGN KEY (organization_id, discipline_id, template_id)
    REFERENCES platform.academic_assessment_templates (organization_id, discipline_id, id)
);
CREATE INDEX assessment_student_history
  ON platform.student_assessments (organization_id, student_id, assessed_on DESC, id)
  WHERE published;

CREATE TABLE platform.student_assessment_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('publish', 'unpublish', 'correct')),
  revision integer NOT NULL CHECK (revision > 1),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, assessment_id, revision, action),
  FOREIGN KEY (organization_id, assessment_id)
    REFERENCES platform.student_assessments (organization_id, id)
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.academic_assessment_templates, platform.student_assessments TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.student_assessment_events TO %I', runtime_name);
END $$;
