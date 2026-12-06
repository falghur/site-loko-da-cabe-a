INSERT INTO platform.permissions (key) VALUES
  ('martial_arts.events.read'),
  ('martial_arts.events.manage'),
  ('martial_arts.events.attendance')
ON CONFLICT DO NOTHING;

INSERT INTO platform.role_permissions (role_key, permission_key)
SELECT role_key, permission_key FROM (VALUES
  ('martial_arts_owner','martial_arts.events.read'),
  ('martial_arts_owner','martial_arts.events.manage'),
  ('martial_arts_owner','martial_arts.events.attendance'),
  ('martial_arts_staff','martial_arts.events.read'),
  ('martial_arts_staff','martial_arts.events.manage'),
  ('martial_arts_staff','martial_arts.events.attendance'),
  ('martial_arts_instructor','martial_arts.events.read'),
  ('martial_arts_instructor','martial_arts.events.attendance')
) AS grants(role_key,permission_key)
WHERE EXISTS (SELECT 1 FROM platform.roles r WHERE r.key=grants.role_key)
  AND EXISTS (SELECT 1 FROM platform.permissions p WHERE p.key=grants.permission_key)
ON CONFLICT DO NOTHING;
