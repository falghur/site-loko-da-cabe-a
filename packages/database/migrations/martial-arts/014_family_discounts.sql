CREATE TABLE platform.family_groups (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  discount_enabled boolean NOT NULL DEFAULT false,
  discount_percent integer NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  discount_scope text NOT NULL DEFAULT 'all_members' CHECK (discount_scope IN ('all_members','additional_members')),
  primary_student_id uuid,
  minimum_eligible_students integer NOT NULL DEFAULT 2 CHECK (minimum_eligible_students BETWEEN 1 AND 20),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,primary_student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
  CHECK (discount_scope <> 'additional_members' OR primary_student_id IS NOT NULL)
);
CREATE TABLE platform.family_group_members (
  organization_id uuid NOT NULL,
  family_group_id uuid NOT NULL,
  student_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,family_group_id,student_id),
  UNIQUE (organization_id,student_id),
  FOREIGN KEY (organization_id,family_group_id) REFERENCES platform.family_groups(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT
);
ALTER TABLE platform.family_groups ADD CONSTRAINT family_group_primary_member
  FOREIGN KEY (organization_id,id,primary_student_id)
  REFERENCES platform.family_group_members(organization_id,family_group_id,student_id)
  DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE platform.charges ADD COLUMN discount_source text NOT NULL DEFAULT 'none'
  CHECK (discount_source IN ('none','manual','family'));
ALTER TABLE platform.charges ADD COLUMN discount_snapshot jsonb;
UPDATE platform.charges SET discount_source=CASE WHEN discount_cents>0 THEN 'manual' ELSE 'none' END;
ALTER TABLE platform.charges DROP CONSTRAINT charges_check;
ALTER TABLE platform.charges DROP CONSTRAINT charges_discount_reason_required;
ALTER TABLE platform.charges ADD CONSTRAINT charges_discount_source_complete CHECK (
  (discount_source='none' AND discount_cents=0 AND discount_snapshot IS NULL)
  OR (discount_source='manual' AND discount_cents>=0 AND discount_reason IS NOT NULL AND length(btrim(discount_reason))>0 AND discount_snapshot IS NULL)
  OR (discount_source='family' AND discount_cents>=0 AND discount_snapshot IS NOT NULL)
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON platform.family_groups,platform.family_group_members TO %I',runtime_name);
END $$;
