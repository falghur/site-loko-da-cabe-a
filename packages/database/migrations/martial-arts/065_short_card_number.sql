-- Keep the existing QR identifiers stable. Numbers are unique within each school.
ALTER TABLE platform.students
  ADD COLUMN card_number text,
  ADD CONSTRAINT students_card_number_format CHECK (card_number ~ '^[0-9]{6}$' AND card_number <> '000000'),
  ADD CONSTRAINT students_card_number_unique UNIQUE (organization_id, card_number);

CREATE FUNCTION platform.assign_student_card_number() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE candidate integer;
BEGIN
  FOR attempt IN 1..64 LOOP
    candidate := 1 + abs(hashtext(gen_random_uuid()::text)::bigint) % 999999;
    NEW.card_number := lpad(candidate::text, 6, '0');
    -- Concurrent registrations must not claim the same available number.
    IF (TG_OP = 'UPDATE' OR pg_try_advisory_xact_lock(hashtext(NEW.organization_id::text), candidate))
       AND NOT EXISTS (
         SELECT 1 FROM platform.students
         WHERE organization_id = NEW.organization_id AND card_number = NEW.card_number
       ) THEN
      RETURN NEW;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate a unique student card number';
END;
$$;

CREATE TRIGGER students_assign_card_number
  BEFORE INSERT OR UPDATE OF card_number ON platform.students
  FOR EACH ROW WHEN (NEW.card_number IS NULL)
  EXECUTE FUNCTION platform.assign_student_card_number();

UPDATE platform.students SET card_number = NULL WHERE card_number IS NULL;
ALTER TABLE platform.students ALTER COLUMN card_number SET NOT NULL;
