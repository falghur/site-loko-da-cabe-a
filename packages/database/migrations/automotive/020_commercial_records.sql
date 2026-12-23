-- Immutable revisions. Only typed projections may leave the administrative boundary.
CREATE TABLE platform.commercial_records (
 organization_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('showroom','price','settings','collection','deal','task','trade','review','offer','sale','expense','delivery','guide','profile')),
 id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 vehicle_id uuid,
 parent_id uuid,
 actor uuid,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 PRIMARY KEY(organization_id,kind,id,revision),
 FOREIGN KEY(organization_id,vehicle_id) REFERENCES platform.vehicles(organization_id,id)
);
CREATE VIEW platform.commercial_current WITH (security_invoker=true) AS
 SELECT DISTINCT ON (organization_id,kind,id) * FROM platform.commercial_records
 ORDER BY organization_id,kind,id,revision DESC;

DO $$
DECLARE runtime_name text := CASE current_database()
 WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT ON platform.commercial_records TO %I',runtime_name);
 EXECUTE format('GRANT SELECT ON platform.commercial_current TO %I',runtime_name);
END $$;
