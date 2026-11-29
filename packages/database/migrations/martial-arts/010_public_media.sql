CREATE TABLE platform.school_media (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),alt text NOT NULL CHECK(length(btrim(alt)) BETWEEN 1 AND 240),
 display_order integer NOT NULL CHECK(display_order>=0),published boolean NOT NULL DEFAULT false,removed_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),created_at timestamptz NOT NULL DEFAULT now(),created_by uuid NOT NULL,
 PRIMARY KEY(organization_id,id)
);
CREATE INDEX school_media_public ON platform.school_media(organization_id,display_order,id) WHERE published AND removed_at IS NULL;
CREATE TABLE platform.school_media_variants (
 organization_id uuid NOT NULL,media_id uuid NOT NULL,variant text NOT NULL CHECK(variant IN ('main','medium','thumb')),
 storage_key text NOT NULL UNIQUE CHECK(storage_key ~ '^[a-f0-9]{32}-(main|medium|thumb)\.webp$'),
 width integer NOT NULL CHECK(width>0),height integer NOT NULL CHECK(height>0),byte_size integer NOT NULL CHECK(byte_size>0),
 PRIMARY KEY(organization_id,media_id,variant),FOREIGN KEY(organization_id,media_id) REFERENCES platform.school_media(organization_id,id) ON DELETE RESTRICT
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.school_media TO %I',runtime_name);
 EXECUTE format('GRANT SELECT,INSERT ON platform.school_media_variants TO %I',runtime_name);
END $$;
