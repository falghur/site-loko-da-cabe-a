CREATE TABLE platform.school_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 80),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  location text NOT NULL DEFAULT '' CHECK (length(location) <= 300),
  capacity integer CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 100000),
  registration_opens_at timestamptz NOT NULL,
  registration_closes_at timestamptz NOT NULL,
  paid boolean NOT NULL DEFAULT false,
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents BETWEEN 0 AND 100000000),
  discipline_id uuid,
  graduation_level_id uuid,
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all','adult','child')),
  class_id uuid,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','canceled','completed')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id),
  FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id),
  FOREIGN KEY (organization_id,discipline_id,graduation_level_id)
    REFERENCES platform.progression_levels(organization_id,discipline_id,id),
  CHECK (ends_at > starts_at),
  CHECK (registration_closes_at >= registration_opens_at),
  CHECK ((paid AND price_cents > 0) OR (NOT paid AND price_cents = 0))
);
CREATE INDEX school_events_public ON platform.school_events(organization_id,starts_at,id)
  WHERE state='published';

CREATE TABLE platform.school_event_registrations (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  student_id uuid NOT NULL,
  requested_by_user_id uuid,
  requested_by_actor_id uuid,
  request_kind text NOT NULL CHECK (request_kind IN ('student','guardian','admin')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected','canceled')),
  charge_id uuid,
  attendance_status text NOT NULL DEFAULT 'unmarked' CHECK (attendance_status IN ('unmarked','present','absent')),
  participation_confirmed_at timestamptz,
  participation_confirmed_by uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,event_id,student_id),
  FOREIGN KEY (organization_id,event_id) REFERENCES platform.school_events(organization_id,id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id),
  FOREIGN KEY (organization_id,charge_id) REFERENCES platform.charges(organization_id,id),
  CHECK ((attendance_status='present') = (participation_confirmed_at IS NOT NULL))
);
CREATE INDEX school_event_registrations_event ON platform.school_event_registrations(organization_id,event_id,status,created_at,id);

CREATE TABLE platform.school_event_registration_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  registration_id uuid,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('created','confirmed','rejected','canceled','attendance_marked','participation_confirmed','event_updated','event_canceled')),
  revision integer NOT NULL CHECK (revision > 0),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,event_id) REFERENCES platform.school_events(organization_id,id),
  FOREIGN KEY (organization_id,registration_id) REFERENCES platform.school_event_registrations(organization_id,id)
);
DO $$ DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.school_events, platform.school_event_registrations TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.school_event_registration_events TO %I',runtime_name);
END $$;
