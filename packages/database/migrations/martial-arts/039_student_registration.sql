CREATE TABLE platform.student_registration_campaigns (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 150),
  expires_on date NOT NULL,
  maximum_submissions integer NOT NULL CHECK (maximum_submissions BETWEEN 1 AND 10000),
  submission_count integer NOT NULL DEFAULT 0 CHECK (submission_count BETWEEN 0 AND maximum_submissions),
  token_digest text NOT NULL CHECK (token_digest ~ '^[a-f0-9]{64}$'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (token_digest),
  CHECK (closed_at IS NULL OR revoked_at IS NULL)
);

CREATE INDEX student_registration_campaigns_history
  ON platform.student_registration_campaigns (organization_id,created_at DESC,id DESC);

CREATE TABLE platform.student_registration_requests (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  submission_key uuid NOT NULL,
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 150),
  date_of_birth date NOT NULL,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  approximate_start_date date,
  guardian_name text CHECK (guardian_name IS NULL OR length(btrim(guardian_name)) BETWEEN 1 AND 150),
  guardian_phone text CHECK (guardian_phone IS NULL OR guardian_phone ~ '^\+[1-9][0-9]{7,14}$'),
  guardian_email text CHECK (guardian_email IS NULL OR length(guardian_email) <= 254),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_at timestamptz,
  reviewed_by uuid,
  identity_verified_at timestamptz,
  identity_verified_by uuid,
  decision_at timestamptz,
  decision_by uuid,
  student_id uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,campaign_id,submission_key),
  FOREIGN KEY (organization_id,campaign_id)
    REFERENCES platform.student_registration_campaigns (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,student_id)
    REFERENCES platform.students (organization_id,id) ON DELETE RESTRICT,
  CHECK ((status = 'approved') = (student_id IS NOT NULL)),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL)),
  CHECK ((identity_verified_at IS NULL) = (identity_verified_by IS NULL)),
  CHECK ((decision_at IS NULL) = (decision_by IS NULL)),
  CHECK (status = 'pending' OR decision_at IS NOT NULL)
);

CREATE INDEX student_registration_requests_review
  ON platform.student_registration_requests (organization_id,status,created_at DESC,id DESC);
CREATE INDEX student_registration_requests_campaign
  ON platform.student_registration_requests (organization_id,campaign_id,status,created_at DESC,id DESC);

CREATE TABLE platform.student_registration_request_modalities (
  organization_id uuid NOT NULL,
  request_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  declared_graduation text CHECK (declared_graduation IS NULL OR length(declared_graduation) <= 150),
  PRIMARY KEY (organization_id,request_id,discipline_id),
  FOREIGN KEY (organization_id,request_id)
    REFERENCES platform.student_registration_requests (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id)
    REFERENCES platform.disciplines (organization_id,id) ON DELETE RESTRICT
);

CREATE TABLE platform.student_registration_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  actor_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('submitted','reviewed','corrected','approved','linked_existing','rejected')),
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,request_id)
    REFERENCES platform.student_registration_requests (organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX student_registration_events_request
  ON platform.student_registration_events (organization_id,request_id,created_at,id);

CREATE TABLE platform.student_registration_campaign_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','link_rotated','closed','revoked')),
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,campaign_id)
    REFERENCES platform.student_registration_campaigns (organization_id,id) ON DELETE RESTRICT
);

CREATE TABLE platform.student_registration_rate_limits (
  organization_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  contact_hash text NOT NULL CHECK (contact_hash ~ '^[a-f0-9]{64}$'),
  window_started timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 1000),
  PRIMARY KEY (organization_id,campaign_id,contact_hash),
  FOREIGN KEY (organization_id,campaign_id)
    REFERENCES platform.student_registration_campaigns (organization_id,id) ON DELETE RESTRICT
);

REVOKE ALL ON platform.student_registration_campaigns, platform.student_registration_requests,
  platform.student_registration_request_modalities, platform.student_registration_events,
  platform.student_registration_campaign_events, platform.student_registration_rate_limits FROM PUBLIC;

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime'
END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.student_registration_campaigns TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.student_registration_requests TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.student_registration_request_modalities TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.student_registration_events, platform.student_registration_campaign_events TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.student_registration_rate_limits TO %I', runtime_name);
END $$;
