CREATE TABLE platform.vehicle_radar_interests (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  customer_name text,
  phone text CHECK (phone ~ '^\+55[1-9][0-9]{9,10}$'),
  recipient_key text CHECK (recipient_key ~ '^[a-f0-9]{64}$'),
  ownership_hash text UNIQUE CHECK (ownership_hash ~ '^[a-f0-9]{64}$'),
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria) = 'object' AND criteria ? 'category'),
  preferences text,
  allow_similar boolean NOT NULL,
  consent_version text NOT NULL,
  consent_source text NOT NULL,
  consented_at timestamptz NOT NULL DEFAULT now(),
  opted_out_at timestamptz,
  phone_verified_at timestamptz,
  state text NOT NULL DEFAULT 'pending_verification'
    CHECK (state IN ('pending_verification','active','paused','fulfilled','expired','cancelled')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  CHECK (state <> 'active' OR (phone_verified_at IS NOT NULL AND opted_out_at IS NULL AND phone IS NOT NULL AND recipient_key IS NOT NULL))
);

CREATE INDEX vehicle_radar_interest_state ON platform.vehicle_radar_interests (organization_id,state,created_at DESC);
CREATE INDEX vehicle_radar_interest_recipient ON platform.vehicle_radar_interests (organization_id,recipient_key);

CREATE TABLE platform.vehicle_radar_matches (
  organization_id uuid NOT NULL,
  interest_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('EXACT','SIMILAR')),
  reasons text[] NOT NULL,
  current_match boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,interest_id,vehicle_id),
  FOREIGN KEY (organization_id,interest_id) REFERENCES platform.vehicle_radar_interests (organization_id,id),
  FOREIGN KEY (organization_id,vehicle_id) REFERENCES platform.vehicles (organization_id,id)
);

CREATE INDEX vehicle_radar_match_vehicle ON platform.vehicle_radar_matches (organization_id,vehicle_id);

CREATE TABLE platform.vehicle_radar_outbox (
  organization_id uuid NOT NULL,
  recipient_key text NOT NULL CHECK (recipient_key ~ '^[a-f0-9]{64}$'),
  vehicle_id uuid NOT NULL,
  interest_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'held_integration_disabled'
    CHECK (state IN ('held_integration_disabled','cancelled')),
  template_key text,
  provider_message_id text,
  delivery_status text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,recipient_key,vehicle_id),
  FOREIGN KEY (organization_id,interest_id,vehicle_id)
    REFERENCES platform.vehicle_radar_matches (organization_id,interest_id,vehicle_id)
);

CREATE TABLE platform.vehicle_radar_limits (
  organization_id uuid NOT NULL,
  key_hash text NOT NULL CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (organization_id,key_hash)
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.vehicle_radar_interests, platform.vehicle_radar_matches, platform.vehicle_radar_outbox TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.vehicle_radar_limits TO %I', runtime_name);
END $$;
