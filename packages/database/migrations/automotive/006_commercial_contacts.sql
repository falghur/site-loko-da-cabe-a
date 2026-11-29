CREATE TABLE platform.commercial_settings (
  organization_id uuid PRIMARY KEY,
  commercial_name text NOT NULL CHECK (length(btrim(commercial_name)) BETWEEN 1 AND 120),
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  telephone text CHECK (telephone IS NULL OR telephone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  address text CHECK (address IS NULL OR length(address) <= 300),
  business_hours text NOT NULL CHECK (length(business_hours) <= 500),
  instagram_profile text CHECK (instagram_profile IS NULL OR instagram_profile ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?$'),
  whatsapp_template text CHECK (whatsapp_template IS NULL OR length(whatsapp_template) <= 500),
  interest_enabled boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL
);

CREATE TABLE platform.automotive_leads (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  vehicle_id uuid,
  vehicle_snapshot jsonb,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  message text CHECK (message IS NULL OR length(message) <= 2000),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','completed','archived')),
  internal_observations text CHECK (internal_observations IS NULL OR length(internal_observations) <= 4000),
  submission_key uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, submission_key),
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES platform.vehicles (organization_id, id) ON DELETE RESTRICT,
  CHECK ((vehicle_id IS NULL) = (vehicle_snapshot IS NULL))
);
CREATE INDEX automotive_leads_recent ON platform.automotive_leads (organization_id, created_at DESC, id DESC);
CREATE INDEX automotive_leads_status ON platform.automotive_leads (organization_id, status, created_at DESC);

CREATE TABLE platform.automotive_lead_limits (
  organization_id uuid NOT NULL,
  contact_hash text NOT NULL CHECK (contact_hash ~ '^[a-f0-9]{64}$'),
  window_started timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 100),
  PRIMARY KEY (organization_id, contact_hash)
);
CREATE INDEX automotive_lead_limits_expiry ON platform.automotive_lead_limits (window_started);

CREATE TABLE platform.automotive_lead_events (
  organization_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('submitted','status_changed','observations_changed')),
  previous_state jsonb,
  new_state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, lead_id) REFERENCES platform.automotive_leads (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX automotive_lead_events_history ON platform.automotive_lead_events (organization_id, lead_id, created_at DESC);

CREATE TABLE platform.automotive_settings_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.commercial_settings, platform.automotive_leads TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.automotive_lead_events, platform.automotive_settings_events TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.automotive_lead_limits TO %I', runtime_name);
  EXECUTE format('REVOKE DELETE ON platform.commercial_settings, platform.automotive_leads, platform.automotive_lead_events FROM %I', runtime_name);
END $$;
