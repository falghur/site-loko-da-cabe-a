CREATE TABLE platform.school_referrals (
 organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), student_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
 PRIMARY KEY(organization_id,id), FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id)
);
CREATE UNIQUE INDEX school_one_active_referral ON platform.school_referrals(organization_id,student_id) WHERE revoked_at IS NULL;
ALTER TABLE platform.experimental_inquiries ADD COLUMN referral_id uuid,
 ADD FOREIGN KEY(organization_id,referral_id) REFERENCES platform.school_referrals(organization_id,id);
CREATE TABLE platform.study_preferences (
 organization_id uuid NOT NULL,material_id uuid NOT NULL,questions boolean NOT NULL,acknowledge boolean NOT NULL,
 actor_id uuid NOT NULL,revision integer NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,material_id,revision),
 FOREIGN KEY(organization_id,material_id) REFERENCES platform.training_materials(organization_id,id)
);
CREATE TABLE platform.study_questions (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),student_id uuid NOT NULL,material_id uuid NOT NULL,
 question text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),answer text,answered_at timestamptz,teacher uuid,
 PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id),
 FOREIGN KEY(organization_id,material_id) REFERENCES platform.training_materials(organization_id,id)
);
CREATE TABLE platform.study_acknowledgments (
 organization_id uuid NOT NULL,student_id uuid NOT NULL,material_id uuid NOT NULL,revision integer NOT NULL,
 read_at timestamptz NOT NULL DEFAULT now(),snapshot jsonb NOT NULL,
 PRIMARY KEY(organization_id,student_id,material_id,revision),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id),
 FOREIGN KEY(organization_id,material_id) REFERENCES platform.training_materials(organization_id,id)
);
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.study_acknowledgments,platform.study_preferences,platform.study_questions,platform.school_referrals TO %I',role_name);
 EXECUTE format('GRANT UPDATE(answer,answered_at,teacher) ON platform.study_questions TO %I',role_name);
 EXECUTE format('GRANT UPDATE(revoked_at) ON platform.school_referrals TO %I',role_name);
END $$;
