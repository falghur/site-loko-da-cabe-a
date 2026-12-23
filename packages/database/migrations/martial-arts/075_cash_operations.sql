CREATE TABLE platform.payment_batches (
 organization_id uuid NOT NULL, id uuid NOT NULL, actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(), request jsonb NOT NULL,
 receipts jsonb NOT NULL, total_cents bigint NOT NULL CHECK(total_cents>0),
 PRIMARY KEY(organization_id,id)
);
CREATE TABLE platform.expense_versions (
 organization_id uuid NOT NULL, id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 actor_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 description text NOT NULL, category text NOT NULL, amount_cents bigint NOT NULL CHECK(amount_cents>0),
 paid_on date NOT NULL, method text, notes text, reason text,
 PRIMARY KEY(organization_id,id,revision), CHECK(revision=1 OR reason IS NOT NULL)
);
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.payment_batches,platform.expense_versions TO %I',role_name);
END $$;
