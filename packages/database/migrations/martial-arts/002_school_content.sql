-- Content is absent until explicitly configured by an authorized organization.
CREATE TABLE platform.school_settings (
  organization_id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  introduction text NOT NULL DEFAULT '' CHECK (length(introduction) <= 4000),
  history text NOT NULL DEFAULT '' CHECK (length(history) <= 8000),
  philosophy text NOT NULL DEFAULT '' CHECK (length(philosophy) <= 4000),
  values_text text NOT NULL DEFAULT '' CHECK (length(values_text) <= 4000),
  homepage_text text NOT NULL DEFAULT '' CHECK (length(homepage_text) <= 4000),
  telephone text CHECK (telephone IS NULL OR telephone ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp text CHECK (whatsapp IS NULL OR whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  address text CHECK (address IS NULL OR length(address) <= 300),
  social_url text CHECK (social_url IS NULL OR length(social_url) <= 2048),
  business_hours text NOT NULL DEFAULT '' CHECK (length(business_hours) <= 1000),
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo' CHECK (length(timezone) <= 100),
  experimental_enabled boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL
);
CREATE TABLE platform.disciplines (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 500),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 8000),
  history text NOT NULL DEFAULT '' CHECK (length(history) <= 8000),
  benefits text NOT NULL DEFAULT '' CHECK (length(benefits) <= 4000),
  audience text NOT NULL DEFAULT '' CHECK (length(audience) <= 1000),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  active boolean NOT NULL DEFAULT true,
  published boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id), UNIQUE (organization_id,slug)
);
CREATE INDEX disciplines_public ON platform.disciplines (organization_id,display_order,id) WHERE active AND published;
CREATE TABLE platform.instructors (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  biography text NOT NULL DEFAULT '' CHECK (length(biography) <= 8000),
  qualifications text NOT NULL DEFAULT '' CHECK (length(qualifications) <= 4000),
  graduation text NOT NULL DEFAULT '' CHECK (length(graduation) <= 1000),
  phone text CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR length(email) <= 254),
  platform_user_id uuid,
  active boolean NOT NULL DEFAULT true,
  published boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);
CREATE TABLE platform.instructor_disciplines (
  organization_id uuid NOT NULL, instructor_id uuid NOT NULL, discipline_id uuid NOT NULL,
  PRIMARY KEY (organization_id,instructor_id,discipline_id),
  FOREIGN KEY (organization_id,instructor_id) REFERENCES platform.instructors(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.school_content_events (
  organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL, resource_type text NOT NULL, resource_id uuid,
  event_type text NOT NULL, revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (organization_id,id)
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.school_settings, platform.disciplines, platform.instructors TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON platform.instructor_disciplines TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.school_content_events TO %I', runtime_name);
END $$;
