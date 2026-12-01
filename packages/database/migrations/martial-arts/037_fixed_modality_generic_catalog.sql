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

  IF NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id = NEW.organization_id) THEN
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
