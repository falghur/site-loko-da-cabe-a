-- Fail closed: exact plaintext/ciphertext equivalence is checked by the
-- application backfill. Its proof is invalidated by any concurrent source or
-- ciphertext write. These locks close the remaining race through finalization.
LOCK TABLE platform.students, platform.student_private_data IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE proof platform_migrations.student_private_data_backfill%ROWTYPE;
DECLARE current_students integer;
DECLARE current_emergency integer;
DECLARE current_observations integer;
DECLARE missing_emergency integer;
DECLARE missing_observations integer;
BEGIN
  SELECT * INTO proof FROM platform_migrations.student_private_data_backfill
    WHERE singleton FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sensitive student data backfill proof is absent or invalidated.';
  END IF;

  SELECT count(*)::integer,
    count(*) FILTER (WHERE emergency_contact IS NOT NULL)::integer,
    count(*) FILTER (WHERE observations IS NOT NULL)::integer
    INTO current_students,current_emergency,current_observations
    FROM platform.students;

  SELECT count(*) FILTER (WHERE s.emergency_contact IS NOT NULL
      AND p.emergency_contact_ciphertext IS NULL)::integer,
    count(*) FILTER (WHERE s.observations IS NOT NULL
      AND p.observations_ciphertext IS NULL)::integer
    INTO missing_emergency,missing_observations
    FROM platform.students s LEFT JOIN platform.student_private_data p
      ON p.organization_id=s.organization_id AND p.student_id=s.id;

  IF proof.student_count <> current_students
    OR proof.emergency_count <> current_emergency
    OR proof.observations_count <> current_observations
    OR missing_emergency <> 0 OR missing_observations <> 0 THEN
    RAISE EXCEPTION 'Sensitive student data backfill integrity check failed.';
  END IF;
END $$;

DROP TRIGGER students_invalidate_private_data_proof_update ON platform.students;
ALTER TABLE platform.students
  DROP COLUMN emergency_contact,
  DROP COLUMN observations;

DROP TRIGGER students_invalidate_private_data_proof_insert_delete ON platform.students;
DROP TRIGGER private_data_invalidate_backfill_proof ON platform.student_private_data;
DROP FUNCTION platform.invalidate_student_private_data_backfill();
DROP TABLE platform_migrations.student_private_data_backfill;
