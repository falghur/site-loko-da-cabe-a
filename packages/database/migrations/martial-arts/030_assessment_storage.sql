CREATE TABLE platform.assessment_templates (
  organization_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array'),
  privacy_notice text NOT NULL CHECK (length(privacy_notice) BETWEEN 1 AND 8000),
  retention_days integer NOT NULL CHECK (retention_days BETWEEN 1 AND 3650),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid NOT NULL,
  PRIMARY KEY (organization_id, version)
);

CREATE TABLE platform.assessment_settings (
  organization_id uuid PRIMARY KEY,
  version integer NOT NULL,
  public_enabled boolean NOT NULL DEFAULT false,
  policy_approved_at timestamptz,
  policy_approved_by uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  FOREIGN KEY (organization_id, version) REFERENCES platform.assessment_templates (organization_id, version),
  CHECK ((policy_approved_at IS NULL) = (policy_approved_by IS NULL)),
  CHECK (NOT public_enabled OR policy_approved_at IS NOT NULL)
);

CREATE TABLE platform.assessments (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  inquiry_id uuid NOT NULL,
  template_version integer NOT NULL,
  token_hash text UNIQUE CHECK (token_hash IS NULL OR token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  erased_at timestamptz,
  answers_ciphertext text,
  precautions_ciphertext text,
  needs_instructor_review boolean NOT NULL DEFAULT false,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, inquiry_id) REFERENCES platform.experimental_inquiries (organization_id, id),
  FOREIGN KEY (organization_id, template_version) REFERENCES platform.assessment_templates (organization_id, version),
  CHECK (token_hash IS NULL OR (submitted_at IS NULL AND erased_at IS NULL)),
  CHECK (reviewed_at IS NULL OR submitted_at IS NOT NULL),
  CHECK (erased_at IS NULL OR (answers_ciphertext IS NULL AND precautions_ciphertext IS NULL))
);
CREATE INDEX assessments_inquiry ON platform.assessments (organization_id, inquiry_id, expires_at DESC);

CREATE TABLE platform.assessment_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, assessment_id) REFERENCES platform.assessments (organization_id, id)
);

DO $$
DECLARE runtime_role text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON platform.assessment_templates, platform.assessment_events TO %I', runtime_role);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.assessment_settings, platform.assessments TO %I', runtime_role);
END $$;
