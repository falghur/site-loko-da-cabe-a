CREATE TABLE platform.financial_plans (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=4000),price_cents bigint NOT NULL CHECK(price_cents BETWEEN 0 AND 9007199254740991),
 interval_months integer NOT NULL CHECK(interval_months BETWEEN 1 AND 120),active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(organization_id,id)
);
CREATE TABLE platform.financial_plan_disciplines (
 organization_id uuid NOT NULL,plan_id uuid NOT NULL,discipline_id uuid NOT NULL,PRIMARY KEY(organization_id,plan_id,discipline_id),
 FOREIGN KEY(organization_id,plan_id) REFERENCES platform.financial_plans(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.student_plans (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),student_id uuid NOT NULL,plan_id uuid NOT NULL,
 agreed_cents bigint NOT NULL CHECK(agreed_cents BETWEEN 0 AND 9007199254740991),interval_months integer NOT NULL CHECK(interval_months BETWEEN 1 AND 120),
 starts_on date NOT NULL,ends_on date,due_day integer NOT NULL CHECK(due_day BETWEEN 1 AND 28),active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,plan_id) REFERENCES platform.financial_plans(organization_id,id) ON DELETE RESTRICT,
 CHECK(ends_on IS NULL OR ends_on>=starts_on)
);
CREATE TABLE platform.charges (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),student_id uuid NOT NULL,student_plan_id uuid,
 kind text NOT NULL CHECK(kind IN ('recurring','enrollment','exam','other')),description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 300),
 period_start date,original_cents bigint NOT NULL CHECK(original_cents BETWEEN 0 AND 9007199254740991),
 discount_cents bigint NOT NULL DEFAULT 0 CHECK(discount_cents>=0 AND discount_cents<=original_cents),
 discount_reason text CHECK(length(discount_reason)<=500),due_date date NOT NULL,cancelled_at timestamptz,cancellation_reason text CHECK(length(cancellation_reason)<=500),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),created_at timestamptz NOT NULL DEFAULT now(),created_by uuid NOT NULL,
 PRIMARY KEY(organization_id,id),FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,student_plan_id) REFERENCES platform.student_plans(organization_id,id) ON DELETE RESTRICT,
 CHECK((kind='recurring')=(student_plan_id IS NOT NULL AND period_start IS NOT NULL)),CHECK(discount_cents=0 OR length(btrim(discount_reason))>0)
);
CREATE UNIQUE INDEX charge_recurring_once ON platform.charges(organization_id,student_plan_id,period_start) WHERE kind='recurring';
CREATE INDEX charges_due ON platform.charges(organization_id,due_date,id);
CREATE TABLE platform.payments (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),charge_id uuid NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 9007199254740991),payment_date date NOT NULL,
 method text NOT NULL CHECK(method IN ('cash','pix','debit_card','credit_card','bank_transfer','other')),
 reference text CHECK(length(reference)<=300),notes text CHECK(length(notes)<=1000),created_at timestamptz NOT NULL DEFAULT now(),created_by uuid NOT NULL,
 reversed_at timestamptz,reversed_by uuid,reversal_reason text CHECK(length(reversal_reason)<=500),
 PRIMARY KEY(organization_id,id),FOREIGN KEY(organization_id,charge_id) REFERENCES platform.charges(organization_id,id) ON DELETE RESTRICT,
 CHECK((reversed_at IS NULL AND reversed_by IS NULL AND reversal_reason IS NULL) OR (reversed_at IS NOT NULL AND reversed_by IS NOT NULL AND length(btrim(reversal_reason))>0))
);
CREATE INDEX payments_charge ON platform.payments(organization_id,charge_id);
CREATE TABLE platform.finance_events (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),actor_id uuid NOT NULL,resource_type text NOT NULL,resource_id uuid NOT NULL,
 event_type text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(organization_id,id)
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.financial_plans,platform.student_plans,platform.charges,platform.payments TO %I',runtime_name);
 EXECUTE format('GRANT SELECT, INSERT, DELETE ON platform.financial_plan_disciplines TO %I',runtime_name);
 EXECUTE format('GRANT SELECT, INSERT ON platform.finance_events TO %I',runtime_name);
END $$;
