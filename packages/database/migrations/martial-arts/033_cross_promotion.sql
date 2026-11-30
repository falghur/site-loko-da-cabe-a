CREATE TABLE platform.cross_promotion_settings (
  organization_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  eyebrow text NOT NULL DEFAULT 'CONHEÇA TAMBÉM' CHECK (length(btrim(eyebrow)) BETWEEN 1 AND 80),
  heading text NOT NULL CHECK (length(btrim(heading)) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR length(description) <= 1000),
  destination_url text NOT NULL CHECK (destination_url ~ '^https?://'),
  cta_label text NOT NULL CHECK (length(btrim(cta_label)) BETWEEN 1 AND 80),
  video_id uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,video_id) REFERENCES platform.video_media (organization_id,id) ON DELETE RESTRICT
);
DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.cross_promotion_settings TO %I', runtime_name);
END $$;
