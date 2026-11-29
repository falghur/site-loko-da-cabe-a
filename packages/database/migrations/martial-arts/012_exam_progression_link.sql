ALTER TABLE platform.progression_events
  ADD COLUMN exam_id uuid,
  ADD COLUMN exam_student_id uuid,
  ADD CONSTRAINT progression_exam_reference_pair
    CHECK ((exam_id IS NULL) = (exam_student_id IS NULL)),
  ADD CONSTRAINT progression_exam_discipline_fk
    FOREIGN KEY (organization_id, discipline_id, exam_id)
    REFERENCES platform.graduation_exams (organization_id, discipline_id, id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT progression_exam_participant_fk
    FOREIGN KEY (organization_id, exam_id, exam_student_id)
    REFERENCES platform.exam_participants (organization_id, exam_id, student_id)
    ON DELETE RESTRICT;

CREATE INDEX progression_exam_reference
  ON platform.progression_events (organization_id, exam_id, exam_student_id)
  WHERE exam_id IS NOT NULL;
