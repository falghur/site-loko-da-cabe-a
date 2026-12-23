ALTER TABLE platform.academic_assessment_templates
 ADD COLUMN curriculum_id uuid,
 ADD COLUMN item_id uuid,
 ADD FOREIGN KEY(organization_id,curriculum_id) REFERENCES platform.curricula(organization_id,id),
 ADD UNIQUE(organization_id,curriculum_id,item_id,audience);
ALTER TABLE platform.student_assessments
 ADD COLUMN curriculum_id uuid,
 ADD COLUMN item_id uuid,
 ADD COLUMN enrollment_id uuid,
 ADD COLUMN supersedes uuid,
 ADD FOREIGN KEY(organization_id,curriculum_id) REFERENCES platform.curricula(organization_id,id),
 ADD FOREIGN KEY(organization_id,enrollment_id) REFERENCES platform.enrollments(organization_id,id),
 ADD FOREIGN KEY(organization_id,supersedes) REFERENCES platform.student_assessments(organization_id,id),
 ADD CONSTRAINT curriculum_context CHECK ((curriculum_id IS NULL AND item_id IS NULL AND enrollment_id IS NULL AND supersedes IS NULL)
   OR (curriculum_id IS NOT NULL AND item_id IS NOT NULL AND enrollment_id IS NOT NULL));
CREATE UNIQUE INDEX curriculum_result_chain ON platform.student_assessments
 (organization_id,student_id,enrollment_id,curriculum_id,item_id,supersedes) NULLS NOT DISTINCT WHERE curriculum_id IS NOT NULL;
