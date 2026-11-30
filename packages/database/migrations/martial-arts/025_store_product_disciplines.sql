-- Product-to-modality links let the public catalog be browsed by the school's
-- published disciplines without making a product belong to only one class.
CREATE TABLE platform.store_product_disciplines (
 organization_id uuid NOT NULL,
 product_id uuid NOT NULL,
 discipline_id uuid NOT NULL,
 PRIMARY KEY (organization_id, product_id, discipline_id),
 FOREIGN KEY (organization_id, product_id) REFERENCES platform.store_products (organization_id, id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id, discipline_id) REFERENCES platform.disciplines (organization_id, id)
);
CREATE INDEX store_product_discipline_filter
 ON platform.store_product_disciplines (organization_id, discipline_id, product_id);

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT, DELETE ON platform.store_product_disciplines TO %I', runtime_name);
END $$;
