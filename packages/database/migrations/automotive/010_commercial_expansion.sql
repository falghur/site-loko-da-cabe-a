CREATE TABLE platform.automotive_testimonials (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  display_name text CHECK (display_name IS NULL OR length(btrim(display_name)) BETWEEN 1 AND 120),
  description text CHECK (description IS NULL OR length(description) <= 2000),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  featured boolean NOT NULL DEFAULT false,
  publication_authorized boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,video_id),
  FOREIGN KEY (organization_id,video_id) REFERENCES platform.video_media (organization_id,id) ON DELETE RESTRICT,
  CHECK (NOT published OR publication_authorized)
);
CREATE INDEX automotive_testimonials_public ON platform.automotive_testimonials (organization_id,display_order,id) WHERE published;

CREATE TABLE platform.vehicle_videos (
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  video_id uuid NOT NULL,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,vehicle_id,video_id),
  UNIQUE (organization_id,vehicle_id,display_order) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (organization_id,vehicle_id) REFERENCES platform.vehicles (organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,video_id) REFERENCES platform.video_media (organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX vehicle_videos_order ON platform.vehicle_videos (organization_id,vehicle_id,display_order);

CREATE TABLE platform.upcoming_arrivals (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  category_id text REFERENCES platform.vehicle_categories (key),
  brand_id uuid,
  model_id uuid,
  model_year integer CHECK (model_year BETWEEN 1886 AND 2200),
  mileage integer CHECK (mileage >= 0),
  description text CHECK (description IS NULL OR length(description) <= 5000),
  expected_on date,
  estimated_price numeric(14,2) CHECK (estimated_price IS NULL OR estimated_price >= 0),
  featured boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  converted_vehicle_id uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,brand_id) REFERENCES platform.vehicle_brands (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,model_id) REFERENCES platform.vehicle_models (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,converted_vehicle_id) REFERENCES platform.vehicles (organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX upcoming_arrivals_public ON platform.upcoming_arrivals (organization_id,display_order,id) WHERE published AND NOT archived;

CREATE TABLE platform.upcoming_arrival_videos (
  organization_id uuid NOT NULL,
  arrival_id uuid NOT NULL,
  video_id uuid NOT NULL,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  PRIMARY KEY (organization_id,arrival_id,video_id),
  UNIQUE (organization_id,arrival_id,display_order) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (organization_id,arrival_id) REFERENCES platform.upcoming_arrivals (organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,video_id) REFERENCES platform.video_media (organization_id,id) ON DELETE RESTRICT
);

CREATE TABLE platform.upcoming_arrival_photos (
  organization_id uuid NOT NULL,
  arrival_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  alt text NOT NULL CHECK (length(btrim(alt)) BETWEEN 1 AND 250),
  publication_authorized boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,arrival_id,id),
  UNIQUE (organization_id,arrival_id,display_order) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (organization_id,arrival_id) REFERENCES platform.upcoming_arrivals (organization_id,id) ON DELETE CASCADE
);
CREATE TABLE platform.upcoming_arrival_photo_variants (
  organization_id uuid NOT NULL,
  arrival_id uuid NOT NULL,
  photo_id uuid NOT NULL,
  variant text NOT NULL CHECK (variant IN ('main','medium','thumb')),
  storage_key text NOT NULL UNIQUE CHECK (storage_key ~ '^[a-f0-9]{32}-(main|medium|thumb)\.webp$'),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  byte_size integer NOT NULL CHECK (byte_size > 0),
  PRIMARY KEY (organization_id,arrival_id,photo_id,variant),
  FOREIGN KEY (organization_id,arrival_id,photo_id) REFERENCES platform.upcoming_arrival_photos (organization_id,arrival_id,id) ON DELETE CASCADE
);

ALTER TABLE platform.automotive_leads ADD COLUMN upcoming_arrival_id uuid;
ALTER TABLE platform.automotive_leads ADD CONSTRAINT automotive_lead_arrival_fk
  FOREIGN KEY (organization_id,upcoming_arrival_id) REFERENCES platform.upcoming_arrivals (organization_id,id) ON DELETE RESTRICT;
ALTER TABLE platform.automotive_leads ADD CONSTRAINT automotive_lead_interest_context
  CHECK (num_nonnulls(vehicle_id,upcoming_arrival_id) <= 1);
ALTER TABLE platform.automotive_leads ADD COLUMN source text NOT NULL DEFAULT 'vehicle' CHECK (source IN ('vehicle','upcoming_arrival','general'));

CREATE TABLE platform.visit_schedule_settings (
  organization_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo' CHECK (timezone = 'America/Sao_Paulo'),
  weekdays smallint[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6]::smallint[],
  opening_time time NOT NULL DEFAULT '09:00',
  closing_time time NOT NULL DEFAULT '18:00',
  duration_minutes smallint NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 240),
  notice_hours smallint NOT NULL DEFAULT 4 CHECK (notice_hours BETWEEN 0 AND 720),
  advance_days smallint NOT NULL DEFAULT 60 CHECK (advance_days BETWEEN 1 AND 365),
  capacity smallint NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 50),
  blocked_dates date[] NOT NULL DEFAULT '{}',
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (opening_time < closing_time),
  CHECK (cardinality(weekdays) BETWEEN 1 AND 7),
  CHECK (weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[])
);

CREATE TABLE platform.visit_appointments (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  lead_id uuid,
  vehicle_id uuid,
  upcoming_arrival_id uuid,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  purpose text NOT NULL CHECK (purpose IN ('store','vehicle','negotiation','trade_in','other')),
  observations text CHECK (observations IS NULL OR length(observations) <= 2000),
  requested_at timestamptz NOT NULL,
  confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','rescheduled','completed','cancelled','no_show')),
  internal_notes text CHECK (internal_notes IS NULL OR length(internal_notes) <= 4000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  submission_key uuid NOT NULL,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,submission_key),
  FOREIGN KEY (organization_id,lead_id) REFERENCES platform.automotive_leads (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,vehicle_id) REFERENCES platform.vehicles (organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,upcoming_arrival_id) REFERENCES platform.upcoming_arrivals (organization_id,id) ON DELETE RESTRICT,
  CHECK (num_nonnulls(vehicle_id,upcoming_arrival_id) <= 1),
  CHECK (status NOT IN ('confirmed','rescheduled') OR confirmed_at IS NOT NULL)
);
CREATE INDEX visit_appointments_date ON platform.visit_appointments (organization_id,requested_at,id);
CREATE INDEX visit_appointments_confirmed ON platform.visit_appointments (organization_id,confirmed_at,id) WHERE status IN ('confirmed','rescheduled');

CREATE TABLE platform.visit_appointment_events (
  organization_id uuid NOT NULL,
  id bigint GENERATED ALWAYS AS IDENTITY,
  appointment_id uuid NOT NULL,
  actor_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('requested','confirmed','rescheduled','completed','cancelled','no_show','note_changed')),
  previous_state jsonb,
  new_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,appointment_id) REFERENCES platform.visit_appointments (organization_id,id) ON DELETE RESTRICT
);

CREATE TABLE platform.cross_promotion_settings (
  organization_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  eyebrow text NOT NULL DEFAULT 'CONHEÇA TAMBÉM' CHECK (length(btrim(eyebrow)) BETWEEN 1 AND 80),
  heading text NOT NULL CHECK (length(btrim(heading)) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR length(description) <= 1000),
  destination_url text NOT NULL CHECK (destination_url ~ '^https?://'),
  cta_label text NOT NULL CHECK (length(btrim(cta_label)) BETWEEN 1 AND 80),
  video_id uuid,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,video_id) REFERENCES platform.video_media (organization_id,id) ON DELETE RESTRICT
);

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.automotive_testimonials, platform.vehicle_videos, platform.upcoming_arrivals, platform.upcoming_arrival_videos, platform.upcoming_arrival_photos, platform.upcoming_arrival_photo_variants, platform.visit_schedule_settings, platform.visit_appointments, platform.visit_appointment_events, platform.cross_promotion_settings TO %I', runtime_name);
  EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE platform.visit_appointment_events_id_seq TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.automotive_leads TO %I', runtime_name);
END $$;
