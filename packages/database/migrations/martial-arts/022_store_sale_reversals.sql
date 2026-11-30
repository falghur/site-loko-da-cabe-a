CREATE TABLE platform.store_sale_reversals (
 organization_id uuid NOT NULL,
 sale_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, sale_id),
 FOREIGN KEY (organization_id, sale_id) REFERENCES platform.store_sales (organization_id, id)
);

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test'
 THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT ON platform.store_sale_reversals TO %I', runtime_name);
END $$;
