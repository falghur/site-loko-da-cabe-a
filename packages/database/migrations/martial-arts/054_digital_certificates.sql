CREATE TABLE platform.school_certificate_templates (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  certificate_type text NOT NULL CHECK (certificate_type IN ('participation','completion')),
  body_text text NOT NULL CHECK (length(btrim(body_text)) BETWEEN 1 AND 3000),
  workload_hours numeric(6,2) NOT NULL CHECK (workload_hours > 0 AND workload_hours <= 1000),
  instructor_name text NOT NULL CHECK (length(btrim(instructor_name)) BETWEEN 1 AND 160),
  instructor_title text NOT NULL CHECK (length(btrim(instructor_title)) BETWEEN 1 AND 160),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id) REFERENCES platform.school_settings(organization_id)
);

CREATE TABLE platform.school_certificates (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  event_id uuid NOT NULL,
  registration_id uuid NOT NULL,
  template_id uuid NOT NULL,
  certificate_type text NOT NULL CHECK (certificate_type IN ('participation','completion')),
  verification_hash char(64) NOT NULL UNIQUE CHECK (verification_hash ~ '^[a-f0-9]{64}$'),
  storage_key text NOT NULL UNIQUE CHECK (storage_key ~ '^[a-f0-9]{32}-certificate\.pdf$'),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  replaces_certificate_id uuid,
  issued_by uuid NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid,
  revoked_at timestamptz,
  revocation_reason text,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id),
  FOREIGN KEY (organization_id,event_id) REFERENCES platform.school_events(organization_id,id),
  FOREIGN KEY (organization_id,registration_id) REFERENCES platform.school_event_registrations(organization_id,id),
  FOREIGN KEY (organization_id,template_id) REFERENCES platform.school_certificate_templates(organization_id,id),
  FOREIGN KEY (organization_id,event_id,student_id) REFERENCES platform.school_event_registrations(organization_id,event_id,student_id),
  FOREIGN KEY (organization_id,replaces_certificate_id) REFERENCES platform.school_certificates(organization_id,id),
  CHECK ((status='active' AND revoked_by IS NULL AND revoked_at IS NULL AND revocation_reason IS NULL) OR
    (status='revoked' AND revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND length(btrim(revocation_reason)) BETWEEN 1 AND 500)),
  UNIQUE (organization_id,id,event_id,student_id,certificate_type)
);
CREATE UNIQUE INDEX school_certificates_one_active
  ON platform.school_certificates(organization_id,event_id,student_id,certificate_type)
  WHERE status='active';
CREATE UNIQUE INDEX school_certificates_single_replacement
  ON platform.school_certificates(organization_id,replaces_certificate_id)
  WHERE replaces_certificate_id IS NOT NULL;
CREATE INDEX school_certificates_student ON platform.school_certificates(organization_id,student_id,issued_at DESC,id);

CREATE FUNCTION platform.prevent_school_certificate_snapshot_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.organization_id,NEW.id,NEW.student_id,NEW.event_id,NEW.registration_id,NEW.template_id,
      NEW.certificate_type,NEW.verification_hash,NEW.storage_key,NEW.snapshot,NEW.replaces_certificate_id,
      NEW.issued_by,NEW.issued_at)
    IS DISTINCT FROM
     ROW(OLD.organization_id,OLD.id,OLD.student_id,OLD.event_id,OLD.registration_id,OLD.template_id,
      OLD.certificate_type,OLD.verification_hash,OLD.storage_key,OLD.snapshot,OLD.replaces_certificate_id,
      OLD.issued_by,OLD.issued_at) THEN
    RAISE EXCEPTION 'Certificate issuance snapshots are immutable';
  END IF;
  IF OLD.status='revoked' AND NEW.status<>'revoked' THEN
    RAISE EXCEPTION 'Revoked certificates cannot be reactivated';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER school_certificates_immutable
  BEFORE UPDATE ON platform.school_certificates
  FOR EACH ROW EXECUTE FUNCTION platform.prevent_school_certificate_snapshot_change();

CREATE TABLE platform.school_certificate_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('issued','revoked','replaced')),
  revision integer NOT NULL CHECK (revision > 0),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,certificate_id) REFERENCES platform.school_certificates(organization_id,id)
);
CREATE INDEX school_certificate_events_history ON platform.school_certificate_events(organization_id,certificate_id,revision,id);

DO $$ DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test'
  ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.school_certificate_templates TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.school_certificates TO %I',runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.school_certificate_events TO %I',runtime_name);
END $$;
