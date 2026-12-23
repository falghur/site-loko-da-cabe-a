CREATE TABLE platform.school_editorial_versions (
 organization_id uuid NOT NULL,id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 actor_id uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL CHECK(state IN ('draft','published','archived')),
 content jsonb NOT NULL,
 PRIMARY KEY(organization_id,id,revision)
);
ALTER TABLE platform.experimental_inquiries ADD COLUMN campaign_id uuid;
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.school_editorial_versions TO %I',role_name);
END $$;
