ALTER TABLE platform.training_materials
  ADD COLUMN notify_students boolean NOT NULL DEFAULT false,
  ADD COLUMN instructor_id uuid,
  ADD FOREIGN KEY (organization_id,instructor_id) REFERENCES platform.instructors(organization_id,id);
CREATE TABLE platform.training_playback (
  organization_id uuid NOT NULL,
  student_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  position_seconds integer NOT NULL CHECK (position_seconds BETWEEN 0 AND 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,student_id,asset_id),
  FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id),
  FOREIGN KEY(organization_id,asset_id) REFERENCES platform.training_material_assets(organization_id,id)
);
ALTER TABLE platform.portal_notifications
  DROP CONSTRAINT portal_notifications_category_check,
  ADD CONSTRAINT portal_notifications_category_check CHECK (category IN (
    'announcement','tuition_upcoming','tuition_overdue','payment_confirmed',
    'graduation_recorded','contract_decision','store_pickup','event_registration','training'
  ));
CREATE TABLE platform.training_material_history (
  organization_id uuid NOT NULL,
  material_id uuid NOT NULL,
  revision integer NOT NULL,
  actor_id uuid NOT NULL,
  state text NOT NULL,
  title text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,material_id,revision)
);
CREATE FUNCTION platform.record_training_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO platform.training_material_history(organization_id,material_id,revision,actor_id,state,title)
    VALUES(NEW.organization_id, NEW.id, NEW.revision, NEW.updated_by, NEW.state, NEW.title);
  RETURN NEW;
END $$;
CREATE TRIGGER training_revision AFTER INSERT OR UPDATE OF revision ON platform.training_materials
  FOR EACH ROW EXECUTE FUNCTION platform.record_training_revision();
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.training_playback TO %I',runtime_name);
 EXECUTE format('GRANT SELECT,INSERT ON platform.training_material_history TO %I',runtime_name);
END $$;
