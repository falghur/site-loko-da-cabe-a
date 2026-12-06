INSERT INTO platform.permissions (key) VALUES
  ('martial_arts.certificates.read'),
  ('martial_arts.certificates.manage')
ON CONFLICT DO NOTHING;

INSERT INTO platform.role_permissions (role_key,permission_key)
SELECT grants.role_key,grants.permission_key
FROM (VALUES
  ('martial_arts_owner','martial_arts.certificates.read'),
  ('martial_arts_owner','martial_arts.certificates.manage'),
  ('martial_arts_staff','martial_arts.certificates.read'),
  ('martial_arts_staff','martial_arts.certificates.manage')
) AS grants(role_key,permission_key)
WHERE EXISTS (SELECT 1 FROM platform.roles r WHERE r.key=grants.role_key)
  AND EXISTS (SELECT 1 FROM platform.permissions p WHERE p.key=grants.permission_key)
ON CONFLICT DO NOTHING;
