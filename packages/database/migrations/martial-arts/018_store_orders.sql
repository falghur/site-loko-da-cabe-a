CREATE TABLE platform.store_orders (
 organization_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 submission_key uuid NOT NULL,
 customer_name text NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 1 AND 160),
 phone text NOT NULL CHECK (length(phone) BETWEEN 10 AND 16),
 email text CHECK (length(email) <= 254),
 message text CHECK (length(message) <= 1000),
 notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
 status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','confirmed','awaiting_payment','ready','completed','cancelled')),
 reservation_expires_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, id),
 UNIQUE (organization_id, submission_key)
);
CREATE INDEX store_orders_status ON platform.store_orders (organization_id, status, created_at DESC, id);

CREATE TABLE platform.store_order_items (
 organization_id uuid NOT NULL,
 order_id uuid NOT NULL,
 sellable_id uuid NOT NULL,
 name text NOT NULL,
 sku text NOT NULL,
 attributes jsonb NOT NULL,
 quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
 unit_cents bigint NOT NULL CHECK (unit_cents BETWEEN 0 AND 9007199254740991),
 PRIMARY KEY (organization_id, order_id, sellable_id),
 FOREIGN KEY (organization_id, order_id) REFERENCES platform.store_orders (organization_id, id),
 FOREIGN KEY (organization_id, sellable_id) REFERENCES platform.store_sellables (organization_id, id)
);
CREATE TABLE platform.store_sales (
 organization_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 operation_key uuid NOT NULL,
 order_id uuid,
 student_id uuid,
 charge_id uuid,
 net_cents bigint NOT NULL CHECK (net_cents BETWEEN 0 AND 9007199254740991),
 discount_reason text CHECK (length(btrim(discount_reason)) BETWEEN 1 AND 500),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, id),
 UNIQUE (organization_id, operation_key),
 UNIQUE (organization_id, order_id),
 UNIQUE (organization_id, charge_id),
 FOREIGN KEY (organization_id, order_id) REFERENCES platform.store_orders (organization_id, id),
 FOREIGN KEY (organization_id, student_id) REFERENCES platform.students (organization_id, id),
 FOREIGN KEY (organization_id, charge_id) REFERENCES platform.charges (organization_id, id),
 CHECK ((student_id IS NULL) = (charge_id IS NULL))
);
CREATE INDEX store_sales_created ON platform.store_sales (organization_id, created_at DESC, id);
CREATE TABLE platform.store_sale_items (
 organization_id uuid NOT NULL,
 sale_id uuid NOT NULL,
 sellable_id uuid NOT NULL,
 name text NOT NULL,
 sku text NOT NULL,
 attributes jsonb NOT NULL,
 quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
 unit_cents bigint NOT NULL CHECK (unit_cents BETWEEN 0 AND 9007199254740991),
 unit_cost_cents bigint CHECK (unit_cost_cents BETWEEN 0 AND 9007199254740991),
 discount_cents bigint NOT NULL DEFAULT 0 CHECK (discount_cents >= 0 AND discount_cents <= unit_cents::numeric * quantity),
 PRIMARY KEY (organization_id, sale_id, sellable_id),
 FOREIGN KEY (organization_id, sale_id) REFERENCES platform.store_sales (organization_id, id),
 FOREIGN KEY (organization_id, sellable_id) REFERENCES platform.store_sellables (organization_id, id)
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.store_orders TO %I',runtime_name);
 EXECUTE format('GRANT SELECT, INSERT ON platform.store_order_items, platform.store_sales, platform.store_sale_items TO %I',runtime_name);
END $$;
