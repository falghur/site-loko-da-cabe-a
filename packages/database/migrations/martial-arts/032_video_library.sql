CREATE TABLE platform.video_media (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('upload','youtube','instagram')),
  external_url text,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description text CHECK (length(description) <= 2000),
  transcript text CHECK (length(transcript) <= 10000),
  poster_alt text CHECK (length(btrim(poster_alt)) BETWEEN 1 AND 250),
  source_key text,
  video_key text,
  poster_key text,
  state text NOT NULL CHECK (state IN ('queued','processing','ready','failed','removed')),
  publication_authorized boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  duration_seconds integer CHECK (duration_seconds BETWEEN 1 AND 300),
  width integer CHECK (width > 0),
  height integer CHECK (height > 0),
  source_bytes bigint CHECK (source_bytes > 0),
  output_bytes bigint CHECK (output_bytes > 0),
  failure_message text CHECK (length(failure_message) <= 500),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  CHECK (
    (source_type='upload' AND external_url IS NULL AND (source_key IS NOT NULL OR state='ready')) OR
    (source_type IN ('youtube','instagram') AND external_url IS NOT NULL AND source_key IS NULL)
  ),
  CHECK (NOT published OR (state='ready' AND publication_authorized)),
  CHECK (state <> 'ready' OR source_type <> 'upload' OR (video_key IS NOT NULL AND duration_seconds IS NOT NULL AND width IS NOT NULL AND height IS NOT NULL))
);
CREATE INDEX video_media_publication ON platform.video_media (organization_id,published,created_at DESC) WHERE state='ready' AND published;

CREATE TABLE platform.video_processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  media_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','complete','failed')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  last_error text CHECK (length(last_error) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,media_id),
  FOREIGN KEY (organization_id,media_id) REFERENCES platform.video_media (organization_id,id) ON DELETE CASCADE
);
CREATE INDEX video_jobs_ready ON platform.video_processing_jobs (available_at,created_at) WHERE state='queued';
CREATE INDEX video_jobs_recovery ON platform.video_processing_jobs (locked_until) WHERE state='running';

CREATE TABLE platform.video_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  media_id uuid NOT NULL,
  actor_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('created','updated','published','unpublished','replaced','removed','retried','processed','processing_failed')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,media_id) REFERENCES platform.video_media (organization_id,id)
);
CREATE INDEX video_events_history ON platform.video_events (organization_id,media_id,created_at DESC,id DESC);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.video_media, platform.video_processing_jobs, platform.video_events TO %I', runtime_name);
  EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE platform.video_events_id_seq TO %I', runtime_name);
END $$;
