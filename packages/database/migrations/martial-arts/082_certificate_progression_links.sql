CREATE TABLE platform.certificate_progression_links (
 organization_id uuid NOT NULL,certificate_id uuid NOT NULL,revision integer NOT NULL CHECK(revision>0),
 progression_id uuid,actor_id uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,certificate_id,revision),
 FOREIGN KEY(organization_id,certificate_id) REFERENCES platform.school_certificates(organization_id,id),
 FOREIGN KEY(organization_id,progression_id) REFERENCES platform.progression_events(organization_id,id)
);
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.certificate_progression_links TO %I',runtime_name);
END $$;
