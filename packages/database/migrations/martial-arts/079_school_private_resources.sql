CREATE TABLE platform.card_portraits (
 organization_id uuid NOT NULL,student_id uuid NOT NULL,revision integer NOT NULL,
 guardian_id uuid, ciphertext text, PRIMARY KEY(organization_id,student_id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id),
 FOREIGN KEY(organization_id,guardian_id) REFERENCES platform.guardians(organization_id,id)
);
CREATE TABLE platform.card_portrait_events (
 organization_id uuid NOT NULL,student_id uuid NOT NULL,revision integer NOT NULL,actor_id uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('authorize','remove','revoke')),guardian_id uuid,
 recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,student_id,revision),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id)
);
CREATE TABLE platform.material_placements (
 organization_id uuid NOT NULL,material_id uuid NOT NULL,revision integer NOT NULL,
 actor_id uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),document boolean NOT NULL,
 event_id uuid,instructions text NOT NULL,material_revision integer NOT NULL,title text NOT NULL,
 PRIMARY KEY(organization_id,material_id,revision),
 FOREIGN KEY(organization_id,material_id) REFERENCES platform.training_materials(organization_id,id),
 FOREIGN KEY(organization_id,event_id) REFERENCES platform.school_events(organization_id,id)
);
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.card_portraits,platform.card_portrait_events,platform.material_placements TO %I',runtime_name);
 EXECUTE format('GRANT UPDATE(revision,guardian_id,ciphertext) ON platform.card_portraits TO %I',runtime_name);
END $$;
