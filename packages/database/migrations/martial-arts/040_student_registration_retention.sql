ALTER TABLE platform.student_registration_requests
  ALTER COLUMN full_name DROP NOT NULL,
  ALTER COLUMN date_of_birth DROP NOT NULL,
  ALTER COLUMN phone DROP NOT NULL,
  ADD COLUMN anonymized_at timestamptz,
  ADD COLUMN anonymized_by uuid,
  ADD CONSTRAINT student_registration_requests_anonymization_actor
    CHECK ((anonymized_at IS NULL) = (anonymized_by IS NULL));

CREATE INDEX student_registration_requests_retention
  ON platform.student_registration_requests (organization_id,created_at,id)
  WHERE anonymized_at IS NULL AND status <> 'approved';

ALTER TABLE platform.student_registration_events
  DROP CONSTRAINT student_registration_events_event_type_check,
  ADD CONSTRAINT student_registration_events_event_type_check
    CHECK (event_type IN ('submitted','reviewed','corrected','approved','linked_existing','rejected','retention_anonymized'));
