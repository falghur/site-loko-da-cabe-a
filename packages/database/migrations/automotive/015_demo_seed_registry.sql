CREATE TABLE platform.demo_seed_runs (
  seed_name text PRIMARY KEY CHECK (seed_name = 'local-demo-data-v1'),
  organization_id uuid NOT NULL,
  reference_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform.demo_seed_records (
  seed_name text NOT NULL REFERENCES platform.demo_seed_runs(seed_name) ON DELETE RESTRICT,
  organization_id uuid NOT NULL,
  table_name text NOT NULL CHECK (table_name ~ '^[a-z][a-z0-9_]{0,62}$'),
  record_key jsonb NOT NULL CHECK (jsonb_typeof(record_key) = 'object'),
  record_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seed_name, table_name, record_key)
);

COMMENT ON TABLE platform.demo_seed_runs IS 'Reference date and organization for explicitly requested local demonstration data.';
COMMENT ON TABLE platform.demo_seed_records IS 'Ownership registry used by the demo-data preview and safe cleanup commands.';
