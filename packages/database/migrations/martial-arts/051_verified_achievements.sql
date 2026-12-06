CREATE TABLE platform.achievement_definitions (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(description) <= 2000),
  icon text NOT NULL CHECK (icon IN ('Award','Medal','Star','Shield','Heart','Target')),
  discipline_id uuid,
  audience text NOT NULL CHECK (audience IN ('adult','child','all')),
  rule text NOT NULL CHECK (rule IN ('manual','attendance','practice_days','graduation','multiple_modalities')),
  threshold integer NOT NULL CHECK (threshold BETWEEN 1 AND 100000),
  hidden boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','active','archived')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines (organization_id,id),
  CHECK (rule <> 'multiple_modalities' OR (discipline_id IS NULL AND threshold >= 2))
);

CREATE TABLE platform.student_achievement_awards (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  achievement_id uuid NOT NULL,
  definition_snapshot jsonb NOT NULL CHECK (jsonb_typeof(definition_snapshot) = 'object'),
  awarded_on date NOT NULL,
  message text NOT NULL CHECK (length(message) <= 2000),
  private_justification text NOT NULL CHECK (length(private_justification) <= 2000),
  source text NOT NULL CHECK (source IN ('automatic','manual')),
  revoked boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,student_id,achievement_id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students (organization_id,id),
  FOREIGN KEY (organization_id,achievement_id) REFERENCES platform.achievement_definitions (organization_id,id)
);

CREATE TABLE platform.achievement_award_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  award_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('grant','correct','revoke','restore')),
  revision integer NOT NULL CHECK (revision > 0),
  justification text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,award_id,revision),
  FOREIGN KEY (organization_id,award_id) REFERENCES platform.student_achievement_awards (organization_id,id)
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.achievement_definitions, platform.student_achievement_awards TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.achievement_award_events TO %I',runtime_name);
END $$;
