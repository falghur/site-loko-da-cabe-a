ALTER TABLE platform.vehicle_events DROP CONSTRAINT vehicle_events_event_type_check;
ALTER TABLE platform.vehicle_events ADD CONSTRAINT vehicle_events_event_type_check
  CHECK (event_type IN ('created','updated','published','hidden','status_changed','status_corrected','archived','social_links_changed'));

CREATE TABLE platform.vehicle_social_links (
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  content_type text NOT NULL CHECK (content_type IN ('post','reel')),
  url text NOT NULL CHECK (length(url) <= 2048 AND url ~ '^https://www\.instagram\.com/(p|reel)/[A-Za-z0-9_-]{1,128}/$'),
  CONSTRAINT vehicle_social_link_type_matches_url CHECK (
    (content_type='post' AND url LIKE 'https://www.instagram.com/p/%') OR
    (content_type='reel' AND url LIKE 'https://www.instagram.com/reel/%')
  ),
  title text CHECK (title IS NULL OR (length(title) BETWEEN 1 AND 120 AND title = btrim(title))),
  display_order integer NOT NULL CHECK (display_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, vehicle_id, id),
  UNIQUE (organization_id, vehicle_id, url),
  CONSTRAINT vehicle_social_link_order UNIQUE (organization_id, vehicle_id, display_order) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES platform.vehicles (organization_id, id) ON DELETE CASCADE
);
DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.vehicle_social_links TO %I', runtime_name);
END $$;
