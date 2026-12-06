-- Catalog only. No existing role or membership receives these permissions.
INSERT INTO platform.permissions (key) VALUES
  ('martial_arts.students.sensitive.read'),
  ('martial_arts.students.sensitive.manage');
