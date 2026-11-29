-- Explicit assignment only: adding permissions does not grant them to existing roles.
INSERT INTO platform.permissions (key) VALUES
  ('martial_arts.settings.read'), ('martial_arts.settings.manage'),
  ('martial_arts.content.read'), ('martial_arts.content.manage'),
  ('martial_arts.disciplines.read'), ('martial_arts.disciplines.manage'),
  ('martial_arts.instructors.read'), ('martial_arts.instructors.manage'),
  ('martial_arts.students.read'), ('martial_arts.students.manage'),
  ('martial_arts.guardians.read'), ('martial_arts.guardians.manage'),
  ('martial_arts.classes.read'), ('martial_arts.classes.manage'),
  ('martial_arts.enrollments.read'), ('martial_arts.enrollments.manage'),
  ('martial_arts.attendance.read'), ('martial_arts.attendance.manage'),
  ('martial_arts.graduation.read'), ('martial_arts.graduation.manage'),
  ('martial_arts.exams.read'), ('martial_arts.exams.manage'),
  ('martial_arts.plans.read'), ('martial_arts.plans.manage'),
  ('martial_arts.charges.read'), ('martial_arts.charges.manage'),
  ('martial_arts.payments.read'), ('martial_arts.payments.manage'),
  ('martial_arts.reports.read'),
  ('martial_arts.inquiries.read'), ('martial_arts.inquiries.manage');
