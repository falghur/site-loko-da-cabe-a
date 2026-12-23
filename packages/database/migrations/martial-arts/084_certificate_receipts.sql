CREATE TABLE platform.certificate_receipts (
 organization_id uuid NOT NULL, student_id uuid NOT NULL, event_id uuid, exam_id uuid,
 received boolean NOT NULL, issuer text CHECK(length(issuer)<=160),
 actor_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(), revision integer NOT NULL CHECK(revision>0),
 CHECK(num_nonnulls(event_id,exam_id)=1),
 FOREIGN KEY(organization_id,event_id,student_id) REFERENCES platform.school_event_registrations(organization_id,event_id,student_id),
 FOREIGN KEY(organization_id,exam_id,student_id) REFERENCES platform.exam_participants(organization_id,exam_id,student_id),
 UNIQUE NULLS NOT DISTINCT(organization_id,student_id,event_id,exam_id,revision)
);
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.certificate_receipts TO %I',runtime_name);
END $$;
