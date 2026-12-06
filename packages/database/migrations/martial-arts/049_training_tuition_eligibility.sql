ALTER TABLE platform.training_library_settings
  ADD COLUMN tuition_enforcement_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN grace_period_days smallint NOT NULL DEFAULT 0 CHECK (grace_period_days BETWEEN 0 AND 365),
  ADD COLUMN policy_configured_at timestamptz,
  ADD COLUMN policy_configured_by uuid;

CREATE TABLE platform.training_library_policy_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('settings_updated','exemption_granted','exemption_revoked')),
  resource_id uuid,
  previous_value jsonb CHECK (previous_value IS NULL OR jsonb_typeof(previous_value)='object'),
  new_value jsonb CHECK (new_value IS NULL OR jsonb_typeof(new_value)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);
CREATE INDEX training_library_policy_events_history
  ON platform.training_library_policy_events (organization_id,created_at DESC,id);

CREATE TABLE platform.training_library_exemptions (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  discipline_id uuid,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid,
  revoked_at timestamptz,
  revocation_reason text CHECK (revocation_reason IS NULL OR length(btrim(revocation_reason)) BETWEEN 5 AND 500),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
  CHECK (starts_on <= ends_on),
  CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL))
);
CREATE UNIQUE INDEX training_library_exemptions_active_scope
  ON platform.training_library_exemptions (organization_id,student_id,discipline_id)
  WHERE revoked_at IS NULL AND discipline_id IS NOT NULL;
CREATE UNIQUE INDEX training_library_exemptions_active_all_modalities
  ON platform.training_library_exemptions (organization_id,student_id)
  WHERE revoked_at IS NULL AND discipline_id IS NULL;
CREATE INDEX training_library_exemptions_valid
  ON platform.training_library_exemptions (organization_id,student_id,discipline_id,starts_on,ends_on)
  WHERE revoked_at IS NULL;

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.training_library_settings,platform.training_library_policy_events,platform.training_library_exemptions TO %I',runtime_name);
END $$;
