CREATE OR REPLACE VIEW platform.panel_assignable_roles AS
SELECT r.key, choices.kind FROM platform.roles r
JOIN (VALUES
  ('automotive_inventory_reader', 'automotive'), ('automotive_inventory_manager', 'automotive'),
  ('automotive_inventory_supervisor', 'automotive'), ('automotive_vehicle_registrar', 'automotive'),
  ('automotive_instagram_editor', 'automotive'), ('automotive_owner', 'automotive'),
  ('martial_arts_owner', 'martial_arts'), ('martial_arts_staff', 'martial_arts'),
  ('martial_arts_instructor', 'martial_arts'), ('martial_arts_finance', 'martial_arts')
) AS choices(role_key, kind) ON choices.role_key=r.key;
