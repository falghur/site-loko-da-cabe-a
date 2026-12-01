ALTER TABLE platform.students
  ADD COLUMN address text CHECK (address IS NULL OR length(address) <= 500),
  ADD COLUMN external_student_identifier text
    CHECK (external_student_identifier IS NULL OR length(btrim(external_student_identifier)) BETWEEN 1 AND 100);

CREATE UNIQUE INDEX students_external_identifier_unique
  ON platform.students (organization_id, lower(btrim(external_student_identifier)))
  WHERE external_student_identifier IS NOT NULL;

ALTER TABLE platform.student_guardians
  ADD COLUMN responsible_payer boolean NOT NULL DEFAULT false;

CREATE TABLE platform.student_admin_batches (
  organization_id uuid NOT NULL,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('import','bulk_modality','bulk_class','bulk_plan','export')),
  source_format text CHECK (source_format IS NULL OR source_format IN ('xlsx','csv')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (organization_id,id),
  CHECK ((kind = 'import') = (source_format IS NOT NULL))
);

CREATE INDEX student_admin_batches_history
  ON platform.student_admin_batches (organization_id,created_at DESC,id DESC);

CREATE TABLE platform.student_admin_batch_rows (
  organization_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  row_key text NOT NULL CHECK (length(row_key) BETWEEN 1 AND 80),
  row_number integer NOT NULL CHECK (row_number BETWEEN 1 AND 1000000),
  status text NOT NULL CHECK (status IN ('created','updated','skipped','failed','applied')),
  issue text CHECK (issue IS NULL OR length(issue) <= 500),
  student_id uuid,
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 100),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,batch_id,row_key),
  FOREIGN KEY (organization_id,batch_id)
    REFERENCES platform.student_admin_batches (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,student_id)
    REFERENCES platform.students (organization_id,id) ON DELETE RESTRICT
);

CREATE INDEX student_admin_batch_rows_summary
  ON platform.student_admin_batch_rows (organization_id,batch_id,status,row_number);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime'
END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.student_admin_batches, platform.student_admin_batch_rows TO %I', runtime_name);
END $$;
