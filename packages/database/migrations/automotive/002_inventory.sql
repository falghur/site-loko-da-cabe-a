CREATE TABLE platform.vehicle_categories (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z_]{1,31}$'),
  label text NOT NULL UNIQUE,
  requires_body boolean NOT NULL DEFAULT false,
  requires_displacement boolean NOT NULL DEFAULT false
);
INSERT INTO platform.vehicle_categories VALUES
  ('car', 'Carro', true, false),
  ('motorcycle', 'Motocicleta', false, true),
  ('other', 'Outro veículo', false, false);

CREATE TABLE platform.vehicle_brands (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  normalized_name text NOT NULL CHECK (normalized_name <> ''),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, normalized_name)
);
CREATE TABLE platform.vehicle_models (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  normalized_name text NOT NULL CHECK (normalized_name <> ''),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, brand_id, id),
  UNIQUE (organization_id, brand_id, normalized_name),
  FOREIGN KEY (organization_id, brand_id) REFERENCES platform.vehicle_brands
);
CREATE TABLE platform.vehicle_model_categories (
  organization_id uuid NOT NULL,
  model_id uuid NOT NULL,
  category_key text NOT NULL REFERENCES platform.vehicle_categories,
  PRIMARY KEY (organization_id, model_id, category_key),
  FOREIGN KEY (organization_id, model_id) REFERENCES platform.vehicle_models
);
CREATE TABLE platform.vehicle_features (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  category_key text REFERENCES platform.vehicle_categories,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  normalized_name text NOT NULL CHECK (normalized_name <> ''),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, normalized_name)
);

CREATE TABLE platform.vehicles (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  stock_code text NOT NULL CHECK (stock_code ~ '^[A-Z0-9][A-Z0-9_-]{0,63}$'),
  slug text CHECK (length(slug) <= 120 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category_key text REFERENCES platform.vehicle_categories,
  brand_id uuid,
  model_id uuid,
  version text,
  manufacture_year smallint CHECK (manufacture_year BETWEEN 1886 AND 32766),
  model_year smallint CHECK (model_year BETWEEN 1886 AND 32767),
  mileage integer CHECK (mileage >= 0),
  price_cents bigint CHECK (price_cents BETWEEN 0 AND 9007199254740991),
  color text,
  fuel text CHECK (fuel IN ('flex','gasoline','diesel','hybrid','electric','ethanol','other')),
  transmission text CHECK (transmission IN ('manual','automatic','cvt','other')),
  engine text,
  description text,
  body_type text,
  doors smallint CHECK (doors BETWEEN 1 AND 8),
  displacement_cc integer CHECK (displacement_cc > 0),
  license_plate text,
  commercial_status text NOT NULL DEFAULT 'available' CHECK (commercial_status IN ('available','reserved','sold')),
  publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','hidden')),
  featured boolean NOT NULL DEFAULT false,
  cover_id uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  sold_at timestamptz,
  archived_at timestamptz,
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, stock_code),
  UNIQUE (organization_id, slug),
  FOREIGN KEY (organization_id, brand_id) REFERENCES platform.vehicle_brands,
  FOREIGN KEY (organization_id, brand_id, model_id) REFERENCES platform.vehicle_models (organization_id, brand_id, id),
  FOREIGN KEY (organization_id, model_id, category_key) REFERENCES platform.vehicle_model_categories,
  CHECK (model_id IS NULL OR (brand_id IS NOT NULL AND category_key IS NOT NULL)),
  CHECK (model_year BETWEEN manufacture_year - 1 AND manufacture_year + 2),
  CHECK ((commercial_status = 'sold') = (sold_at IS NOT NULL)),
  CHECK (archived_at IS NULL OR publication_status <> 'published'),
  CHECK (publication_status <> 'published' OR (
    slug IS NOT NULL AND model_id IS NOT NULL AND manufacture_year IS NOT NULL AND model_year IS NOT NULL
    AND price_cents IS NOT NULL AND price_cents > 0 AND mileage IS NOT NULL AND color IS NOT NULL
    AND fuel IS NOT NULL AND transmission IS NOT NULL AND description IS NOT NULL
    AND published_at IS NOT NULL AND cover_id IS NOT NULL
  ))
);

-- A trusted media writer will supply verified covers in the media GOAL.
CREATE TABLE platform.vehicle_verified_covers (
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  src text NOT NULL CHECK (src ~ '^https://[^[:space:]]+$'),
  alt text NOT NULL CHECK (length(btrim(alt)) > 0),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  PRIMARY KEY (organization_id, vehicle_id, id),
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES platform.vehicles
);
ALTER TABLE platform.vehicles ADD FOREIGN KEY (organization_id, id, cover_id)
  REFERENCES platform.vehicle_verified_covers (organization_id, vehicle_id, id);

CREATE TABLE platform.vehicle_feature_links (
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  feature_id uuid NOT NULL,
  PRIMARY KEY (organization_id, vehicle_id, feature_id),
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES platform.vehicles,
  FOREIGN KEY (organization_id, feature_id) REFERENCES platform.vehicle_features
);
CREATE TABLE platform.vehicle_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','updated','published','hidden','status_changed','status_corrected','archived')),
  previous_state jsonb,
  new_state jsonb NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES platform.vehicles,
  CHECK (event_type <> 'status_corrected' OR reason IS NOT NULL)
);
CREATE INDEX vehicle_events_history ON platform.vehicle_events (organization_id, vehicle_id, created_at, id);
CREATE INDEX vehicles_recent ON platform.vehicles (organization_id, updated_at DESC, id);
CREATE INDEX vehicles_public_order ON platform.vehicles
  (organization_id, (CASE commercial_status WHEN 'available' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END), published_at DESC, slug)
  WHERE publication_status = 'published' AND archived_at IS NULL;

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON platform.vehicle_categories, platform.vehicle_verified_covers FROM %I', runtime_name);
  EXECUTE format('REVOKE UPDATE, DELETE ON platform.vehicle_events FROM %I', runtime_name);
  EXECUTE format('REVOKE DELETE ON platform.vehicles, platform.vehicle_brands, platform.vehicle_models, platform.vehicle_features FROM %I', runtime_name);
END $$;

CREATE FUNCTION platform.enforce_published_category() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.publication_status = 'published' AND EXISTS (
    SELECT 1 FROM platform.vehicle_categories c WHERE c.key = NEW.category_key AND (
      (c.requires_body AND nullif(btrim(NEW.body_type), '') IS NULL) OR
      (c.requires_displacement AND NEW.fuel <> 'electric' AND NEW.displacement_cc IS NULL)
    )
  ) THEN
    RAISE EXCEPTION 'Published vehicle violates category requirements' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER enforce_published_category BEFORE INSERT OR UPDATE ON platform.vehicles
FOR EACH ROW EXECUTE FUNCTION platform.enforce_published_category();
