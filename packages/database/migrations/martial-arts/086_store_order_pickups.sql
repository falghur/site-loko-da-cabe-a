CREATE TABLE platform.store_order_pickups (
 organization_id uuid NOT NULL,order_id uuid NOT NULL,actor_id uuid NOT NULL,
 picked_up_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,order_id),
 FOREIGN KEY(organization_id,order_id) REFERENCES platform.store_sales(organization_id,order_id)
);
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.store_order_pickups TO %I',runtime_name);
END $$;
