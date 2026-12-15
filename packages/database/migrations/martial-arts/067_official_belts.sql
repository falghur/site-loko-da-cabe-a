-- Opt-in only after the whole sequence has been reconciled by the provisioner.
ALTER TABLE platform.fixed_modalities ADD COLUMN official_belts boolean NOT NULL DEFAULT false;
ALTER TABLE platform.progression_levels
  ADD COLUMN official_position integer CHECK (official_position > 0),
  ADD COLUMN dan_number integer CHECK (dan_number IS NULL OR (dan_number > 0 AND official_position IS NOT NULL)),
  ADD CONSTRAINT belt_position UNIQUE (organization_id, discipline_id, official_position);
ALTER TABLE platform.student_events ADD COLUMN previous_months integer, ADD COLUMN new_months integer;

CREATE FUNCTION platform.guard_official_belts() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (
    SELECT 1 FROM platform.fixed_modalities WHERE organization_id=OLD.organization_id
      AND discipline_id=OLD.discipline_id AND official_belts
  ) THEN
    IF TG_OP='DELETE' OR OLD.official_position IS NULL OR
      (to_jsonb(NEW) - 'minimum_months' - 'revision') IS DISTINCT FROM
      (to_jsonb(OLD) - 'minimum_months' - 'revision') OR
      NEW.revision <> OLD.revision + 1 OR
      (OLD.minimum_months IS NULL OR NEW.minimum_months IS NULL OR NEW.minimum_months < 1)
    THEN RAISE EXCEPTION 'Catálogo oficial protegido' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM platform.fixed_modalities WHERE organization_id=NEW.organization_id
      AND discipline_id=NEW.discipline_id AND official_belts)
  THEN RAISE EXCEPTION 'Catálogo oficial protegido' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_official_belts BEFORE INSERT OR UPDATE OR DELETE ON platform.progression_levels
  FOR EACH ROW EXECUTE FUNCTION platform.guard_official_belts();
