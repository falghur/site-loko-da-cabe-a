CREATE TABLE platform.automotive_branding_media (
  organization_id uuid NOT NULL,
  slot text NOT NULL CHECK (slot IN ('logo', 'hero', 'institutional')),
  id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  alt text NOT NULL CHECK (length(btrim(alt)) BETWEEN 1 AND 250),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  sizes jsonb NOT NULL CHECK (jsonb_typeof(sizes) = 'object'),
  revision integer NOT NULL CHECK (revision > 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, slot)
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.automotive_branding_media TO %I', runtime_name);
END $$;
