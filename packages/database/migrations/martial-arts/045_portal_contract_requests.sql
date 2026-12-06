CREATE TABLE platform.portal_contract_requests (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('plan','modalities','schedule')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
  current_snapshot jsonb NOT NULL CHECK (jsonb_typeof(current_snapshot) = 'array'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','canceled')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  CHECK ((status='pending') = (decided_at IS NULL)),
  CHECK ((decided_at IS NULL) = (decided_by IS NULL))
);
CREATE UNIQUE INDEX portal_contract_requests_one_pending ON platform.portal_contract_requests (organization_id,student_id) WHERE status='pending';
CREATE INDEX portal_contract_requests_review ON platform.portal_contract_requests (organization_id,status,created_at DESC);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.portal_contract_requests TO %I', runtime_name);
END $$;
