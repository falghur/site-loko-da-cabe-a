CREATE TABLE platform.portal_announcement_settings (
  organization_id uuid PRIMARY KEY,
  upcoming_tuition_enabled boolean NOT NULL DEFAULT true,
  overdue_tuition_enabled boolean NOT NULL DEFAULT true,
  payment_confirmed_enabled boolean NOT NULL DEFAULT true,
  graduation_recorded_enabled boolean NOT NULL DEFAULT true,
  contract_decision_enabled boolean NOT NULL DEFAULT true,
  store_pickup_enabled boolean NOT NULL DEFAULT true,
  tuition_reminder_days integer NOT NULL DEFAULT 3 CHECK (tuition_reminder_days BETWEEN 0 AND 30),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);

CREATE TABLE platform.portal_announcements (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 5000),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','archived')),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz,
  audience jsonb NOT NULL CHECK (jsonb_typeof(audience)='object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (organization_id,id),
  CHECK (expires_at IS NULL OR expires_at > starts_at),
  CHECK ((state='published')=(published_at IS NOT NULL))
);
CREATE INDEX portal_announcements_schedule ON platform.portal_announcements (organization_id,state,starts_at,expires_at,id);

CREATE TABLE platform.portal_notifications (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL,
  student_id uuid NOT NULL,
  announcement_id uuid,
  category text NOT NULL CHECK (category IN ('announcement','tuition_upcoming','tuition_overdue','payment_confirmed','graduation_recorded','contract_decision','store_pickup')),
  required_scope text NOT NULL CHECK (required_scope IN ('academic','financial','contract')),
  source_key text NOT NULL CHECK (length(source_key) BETWEEN 1 AND 240),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 2000),
  href text NOT NULL CHECK (href LIKE '/portal/%' AND href NOT LIKE '//%'),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,recipient_user_id,student_id,source_key),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,announcement_id) REFERENCES platform.portal_announcements(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX portal_notifications_inbox ON platform.portal_notifications (organization_id,recipient_user_id,created_at DESC,id);

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.portal_announcement_settings,platform.portal_announcements,platform.portal_notifications TO %I',runtime_name);
END $$;
