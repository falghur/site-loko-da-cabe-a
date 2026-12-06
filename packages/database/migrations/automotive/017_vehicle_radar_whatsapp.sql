CREATE TABLE platform.vehicle_radar_delivery_settings (
  organization_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  emergency_stop boolean NOT NULL DEFAULT true,
  approval_mode text NOT NULL DEFAULT 'manual' CHECK (approval_mode IN ('manual','automatic')),
  exact_enabled boolean NOT NULL DEFAULT true,
  similar_enabled boolean NOT NULL DEFAULT false,
  daily_limit integer NOT NULL DEFAULT 5 CHECK (daily_limit BETWEEN 1 AND 10000),
  monthly_limit integer NOT NULL DEFAULT 30 CHECK (monthly_limit BETWEEN 1 AND 300000),
  budget_cents integer NOT NULL DEFAULT 0 CHECK (budget_cents >= 0),
  estimated_cost_cents integer NOT NULL DEFAULT 0 CHECK (estimated_cost_cents >= 0),
  cooldown_hours integer NOT NULL DEFAULT 72 CHECK (cooldown_hours BETWEEN 1 AND 8760),
  interest_days integer NOT NULL DEFAULT 90 CHECK (interest_days BETWEEN 1 AND 365),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CHECK (enabled=false OR (budget_cents>0 AND estimated_cost_cents>0))
);

CREATE TABLE platform.vehicle_radar_phone_challenges (
  organization_id uuid NOT NULL,
  interest_id uuid NOT NULL,
  challenge_hash text NOT NULL CHECK (challenge_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  PRIMARY KEY (organization_id,interest_id),
  UNIQUE (organization_id,challenge_hash),
  FOREIGN KEY (organization_id,interest_id) REFERENCES platform.vehicle_radar_interests (organization_id,id),
  CHECK (expires_at>created_at)
);

CREATE TABLE platform.vehicle_radar_suppressions (
  organization_id uuid NOT NULL,
  recipient_key text NOT NULL CHECK (recipient_key ~ '^[a-f0-9]{64}$'),
  suppressed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,recipient_key)
);

ALTER TABLE platform.vehicle_radar_outbox
  DROP CONSTRAINT vehicle_radar_outbox_state_check,
  ADD CONSTRAINT vehicle_radar_outbox_state_check CHECK (state IN (
    'held_integration_disabled','cancelled','pending_approval','queued','dispatching',
    'accepted','sent','delivered','read','failed','suppressed','ambiguous'
  )),
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_by uuid,
  ADD COLUMN claim_id uuid UNIQUE,
  ADD COLUMN claimed_at timestamptz,
  ADD COLUMN failure_code text,
  ADD COLUMN provider_status_at timestamptz;

CREATE UNIQUE INDEX vehicle_radar_provider_message
  ON platform.vehicle_radar_outbox (organization_id,provider_message_id)
  WHERE provider_message_id IS NOT NULL;

CREATE INDEX vehicle_radar_dispatch_queue ON platform.vehicle_radar_outbox (organization_id,state,next_attempt_at,created_at);

CREATE TABLE platform.vehicle_radar_dispatch_reservations (
  organization_id uuid NOT NULL,
  claim_id uuid NOT NULL PRIMARY KEY,
  recipient_key text NOT NULL,
  vehicle_id uuid NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  estimated_cost_cents integer NOT NULL CHECK (estimated_cost_cents > 0),
  released_at timestamptz,
  FOREIGN KEY (organization_id,recipient_key,vehicle_id)
    REFERENCES platform.vehicle_radar_outbox (organization_id,recipient_key,vehicle_id)
);
CREATE INDEX vehicle_radar_quota_usage ON platform.vehicle_radar_dispatch_reservations (organization_id,reserved_at)
  WHERE released_at IS NULL;
CREATE INDEX vehicle_radar_recipient_cooldown ON platform.vehicle_radar_dispatch_reservations (organization_id,recipient_key,reserved_at)
  WHERE released_at IS NULL;

CREATE TABLE platform.vehicle_radar_inbound_receipts (
  organization_id uuid NOT NULL,
  event_hash text NOT NULL CHECK (event_hash ~ '^[a-f0-9]{64}$'),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,event_hash)
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.vehicle_radar_delivery_settings, platform.vehicle_radar_phone_challenges, platform.vehicle_radar_dispatch_reservations TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.vehicle_radar_suppressions TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.vehicle_radar_inbound_receipts TO %I', runtime_name);
END $$;
