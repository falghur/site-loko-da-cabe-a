CREATE TABLE platform.store_settings (
 organization_id uuid PRIMARY KEY,
 public_enabled boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);

CREATE TABLE platform.store_categories (
 organization_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
 active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 PRIMARY KEY (organization_id, id)
);
CREATE UNIQUE INDEX store_category_name ON platform.store_categories (organization_id, lower(btrim(name)));

CREATE TABLE platform.store_products (
 organization_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 category_id uuid NOT NULL,
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
 slug text NOT NULL CHECK (length(slug) <= 180 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 500),
 description text NOT NULL DEFAULT '' CHECK (length(description) <= 10000),
 internal_notes text NOT NULL DEFAULT '' CHECK (length(internal_notes) <= 4000),
 price_cents bigint NOT NULL CHECK (price_cents BETWEEN 0 AND 9007199254740991),
 cost_cents bigint CHECK (cost_cents BETWEEN 0 AND 9007199254740991),
 featured boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true,
 published boolean NOT NULL DEFAULT false,
 public_orderable boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 PRIMARY KEY (organization_id, id),
 UNIQUE (organization_id, slug),
 FOREIGN KEY (organization_id, category_id) REFERENCES platform.store_categories (organization_id, id)
);
CREATE INDEX store_product_catalog ON platform.store_products (organization_id, featured DESC, name, id)
 WHERE active AND published;
CREATE INDEX store_product_category ON platform.store_products (organization_id, category_id);

-- A product sold without variations has a single stock record with empty attributes.
-- SKU uniqueness spans the simple and configurable stock records.
CREATE TABLE platform.store_sellables (
 organization_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL,
 sku text NOT NULL CHECK (length(btrim(sku)) BETWEEN 1 AND 80),
 attributes jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
 price_cents bigint CHECK (price_cents BETWEEN 0 AND 9007199254740991),
 cost_cents bigint CHECK (cost_cents BETWEEN 0 AND 9007199254740991),
 active boolean NOT NULL DEFAULT true,
 physical integer NOT NULL DEFAULT 0 CHECK (physical >= 0),
 reserved integer NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND physical),
 minimum integer NOT NULL DEFAULT 0 CHECK (minimum >= 0),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 PRIMARY KEY (organization_id, id),
 UNIQUE (organization_id, product_id, id),
 UNIQUE (organization_id, product_id, attributes),
 FOREIGN KEY (organization_id, product_id) REFERENCES platform.store_products (organization_id, id)
);
CREATE UNIQUE INDEX store_sellable_sku ON platform.store_sellables (organization_id, lower(btrim(sku)));

CREATE TABLE platform.store_inventory_movements (
 organization_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 sellable_id uuid NOT NULL,
 physical_delta integer NOT NULL DEFAULT 0,
 reserved_delta integer NOT NULL DEFAULT 0,
 kind text NOT NULL CHECK (kind IN ('entry', 'adjustment', 'sale', 'reservation', 'release', 'return')),
 actor_id uuid,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
 transaction_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (physical_delta <> 0 OR reserved_delta <> 0),
 PRIMARY KEY (organization_id, id),
 FOREIGN KEY (organization_id, sellable_id) REFERENCES platform.store_sellables (organization_id, id)
);
CREATE INDEX store_inventory_history ON platform.store_inventory_movements (organization_id, sellable_id, created_at DESC, id);

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.store_settings, platform.store_categories, platform.store_products, platform.store_sellables TO %I', runtime_name);
 EXECUTE format('GRANT SELECT, INSERT ON platform.store_inventory_movements TO %I', runtime_name);
END $$;
