CREATE TABLE platform.fixed_modalities (
  organization_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, discipline_id),
  UNIQUE (organization_id, slug),
  FOREIGN KEY (organization_id, discipline_id)
    REFERENCES platform.disciplines (organization_id, id) ON DELETE RESTRICT
);

CREATE OR REPLACE FUNCTION platform.guard_fixed_modality_catalog()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE canonical record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id = NEW.organization_id) THEN
      RAISE EXCEPTION 'Esta organização usa um conjunto fixo de modalidades.'
        USING ERRCODE = '23514', CONSTRAINT = 'fixed_modalities_no_extra';
    END IF;
    RETURN NEW;
  END IF;

  SELECT f.slug, f.name INTO canonical
    FROM platform.fixed_modalities f
   WHERE f.organization_id = NEW.organization_id AND f.discipline_id = NEW.id;
  IF FOUND THEN
    IF NEW.slug IS DISTINCT FROM canonical.slug OR NEW.name IS DISTINCT FROM canonical.name THEN
      RAISE EXCEPTION 'O nome e o endereço público da modalidade oficial são fixos.'
        USING ERRCODE = '23514', CONSTRAINT = 'fixed_modalities_identity';
    END IF;
    IF NOT NEW.active THEN
      RAISE EXCEPTION 'As modalidades oficiais não podem ser desativadas.'
        USING ERRCODE = '23514', CONSTRAINT = 'fixed_modalities_active';
    END IF;
  ELSIF NEW.active OR NEW.published THEN
    RAISE EXCEPTION 'Modalidades históricas não podem ser reativadas ou publicadas.'
      USING ERRCODE = '23514', CONSTRAINT = 'fixed_modalities_legacy_hidden';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER fixed_modality_catalog_guard
BEFORE INSERT OR UPDATE OF slug, name, active, published ON platform.disciplines
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_catalog();

CREATE OR REPLACE FUNCTION platform.guard_fixed_modality_reference()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.discipline_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.discipline_id IS NOT DISTINCT FROM OLD.discipline_id THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id = NEW.organization_id)
     AND NOT EXISTS (
       SELECT 1 FROM platform.fixed_modalities f
        WHERE f.organization_id = NEW.organization_id AND f.discipline_id = NEW.discipline_id
     ) THEN
    RAISE EXCEPTION 'Novos vínculos devem usar uma modalidade oficial.'
      USING ERRCODE = '23514', CONSTRAINT = 'fixed_modalities_operational_reference';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER fixed_modalities_guard_classes
BEFORE INSERT OR UPDATE OF discipline_id ON platform.classes
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_enrollments
BEFORE INSERT OR UPDATE OF discipline_id ON platform.enrollments
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_inquiries
BEFORE INSERT OR UPDATE OF discipline_id ON platform.experimental_inquiries
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_plan_disciplines
BEFORE INSERT OR UPDATE OF discipline_id ON platform.financial_plan_disciplines
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_exams
BEFORE INSERT OR UPDATE OF discipline_id ON platform.graduation_exams
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_instructor_disciplines
BEFORE INSERT OR UPDATE OF discipline_id ON platform.instructor_disciplines
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_progression_current
BEFORE INSERT OR UPDATE OF discipline_id ON platform.progression_current
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_progression_events
BEFORE INSERT OR UPDATE OF discipline_id ON platform.progression_events
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_progression_levels
BEFORE INSERT OR UPDATE OF discipline_id ON platform.progression_levels
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();
CREATE TRIGGER fixed_modalities_guard_store_product_disciplines
BEFORE INSERT OR UPDATE OF discipline_id ON platform.store_product_disciplines
FOR EACH ROW EXECUTE FUNCTION platform.guard_fixed_modality_reference();

REVOKE ALL ON platform.fixed_modalities FROM PUBLIC;
DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime'
END;
BEGIN
  EXECUTE format('REVOKE ALL ON platform.fixed_modalities FROM %I', runtime_name);
  EXECUTE format('GRANT SELECT ON platform.fixed_modalities TO %I', runtime_name);
END $$;
