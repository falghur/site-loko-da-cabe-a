-- Reissue only the short printed identifier. QR tokens are unchanged.
ALTER TABLE platform.students DROP CONSTRAINT students_card_number_format;

CREATE OR REPLACE FUNCTION platform.assign_student_card_number() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  entropy bytea;
BEGIN
  FOR attempt IN 1..64 LOOP
    entropy := sha256(uuid_send(gen_random_uuid()));
    NEW.card_number := '';
    FOR idx IN 0..7 LOOP
      NEW.card_number := NEW.card_number || substr(alphabet, 1 + (get_byte(entropy, idx) % 32), 1);
    END LOOP;
    IF NEW.card_number !~ '[A-Z]' OR NEW.card_number !~ '[2-9]' THEN CONTINUE; END IF;
    IF (TG_OP = 'UPDATE' OR pg_try_advisory_xact_lock(hashtext(NEW.organization_id::text), hashtext(NEW.card_number)))
       AND NOT EXISTS (
         SELECT 1 FROM platform.students
         WHERE organization_id = NEW.organization_id AND card_number = NEW.card_number
       ) THEN
      RETURN NEW;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate a unique student card code';
END;
$$;

UPDATE platform.students SET card_number = NULL WHERE length(card_number) = 6;
ALTER TABLE platform.students ADD CONSTRAINT students_card_number_format
  CHECK (card_number ~ '^[A-HJ-NP-Z2-9]{8}$' AND card_number ~ '[A-Z]' AND card_number ~ '[2-9]');
