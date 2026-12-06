-- Temporary additive phase. The application backfill encrypts existing values;
-- migration 059 removes the old plaintext columns only after verification.
CREATE TABLE platform.student_private_data (
  organization_id uuid NOT NULL,
  student_id uuid NOT NULL,
  emergency_contact_ciphertext text,
  observations_ciphertext text,
  emergency_revision integer NOT NULL DEFAULT 0 CHECK (emergency_revision >= 0),
  observations_revision integer NOT NULL DEFAULT 0 CHECK (observations_revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,student_id),
  FOREIGN KEY (organization_id,student_id)
    REFERENCES platform.students (organization_id,id) ON DELETE RESTRICT
);

CREATE TABLE platform.student_private_data_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN (
    'emergency_read','emergency_updated','observations_read','observations_updated'
  )),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,student_id)
    REFERENCES platform.students (organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX student_private_data_events_student
  ON platform.student_private_data_events (organization_id,student_id,occurred_at DESC,id);

-- Proof is written only by the verified backfill tool using the migrator role.
-- Triggers invalidate it if either plaintext source or ciphertext changes.
CREATE TABLE platform_migrations.student_private_data_backfill (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  student_count integer NOT NULL CHECK (student_count >= 0),
  emergency_count integer NOT NULL CHECK (emergency_count >= 0),
  observations_count integer NOT NULL CHECK (observations_count >= 0),
  source_digest text NOT NULL CHECK (source_digest ~ '^[0-9a-f]{64}$'),
  ciphertext_digest text NOT NULL CHECK (ciphertext_digest ~ '^[0-9a-f]{64}$'),
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION platform.invalidate_student_private_data_backfill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, platform_migrations AS $$
BEGIN
  DELETE FROM platform_migrations.student_private_data_backfill;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION platform.invalidate_student_private_data_backfill() FROM PUBLIC;
CREATE TRIGGER students_invalidate_private_data_proof_insert_delete
  AFTER INSERT OR DELETE ON platform.students
  FOR EACH STATEMENT EXECUTE FUNCTION platform.invalidate_student_private_data_backfill();
CREATE TRIGGER students_invalidate_private_data_proof_update
  AFTER UPDATE OF emergency_contact, observations ON platform.students
  FOR EACH STATEMENT EXECUTE FUNCTION platform.invalidate_student_private_data_backfill();
CREATE TRIGGER private_data_invalidate_backfill_proof
  AFTER INSERT OR UPDATE OR DELETE ON platform.student_private_data
  FOR EACH STATEMENT EXECUTE FUNCTION platform.invalidate_student_private_data_backfill();

DO $$
DECLARE runtime_role text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.student_private_data TO %I',runtime_role);
  EXECUTE format('GRANT SELECT, INSERT ON platform.student_private_data_events TO %I',runtime_role);
END $$;
