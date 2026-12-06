CREATE TABLE platform.portal_push_settings (
  organization_id uuid PRIMARY KEY REFERENCES platform.organizations(id),
  enabled boolean NOT NULL DEFAULT false,
  categories text[] NOT NULL
);

CREATE TABLE platform.portal_push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  session_id uuid NOT NULL REFERENCES platform.sessions(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  public_key text NOT NULL,
  auth_key text NOT NULL,
  expires_at timestamptz,
  categories text[] NOT NULL,
  enabled_since timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,user_id) REFERENCES platform.portal_accounts(organization_id,user_id) ON DELETE CASCADE
);
CREATE INDEX portal_push_devices_recipient ON platform.portal_push_devices(organization_id,user_id);

CREATE TABLE platform.portal_push_deliveries (
  device_id uuid NOT NULL REFERENCES platform.portal_push_devices(id) ON DELETE CASCADE,
  notification_key text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  PRIMARY KEY (device_id,notification_key)
);
CREATE INDEX portal_push_deliveries_pending ON platform.portal_push_deliveries(next_attempt_at) WHERE finished_at IS NULL;

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'platform_core_test' THEN 'platform_core_runtime_test' ELSE 'platform_core_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.portal_push_settings TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.portal_push_devices, platform.portal_push_deliveries TO %I', runtime_name);
END $$;
