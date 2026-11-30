ALTER TABLE platform.commercial_settings
  ALTER COLUMN whatsapp_number DROP NOT NULL,
  ADD COLUMN branding jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(branding) = 'object');
