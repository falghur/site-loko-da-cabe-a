INSERT INTO platform.permissions (key) VALUES ('automotive.social_links.manage');
INSERT INTO platform.roles (key) VALUES ('automotive_vehicle_registrar'), ('automotive_instagram_editor');
INSERT INTO platform.role_permissions (role_key, permission_key) VALUES
  ('automotive_vehicle_registrar', 'automotive.admin.access'),
  ('automotive_vehicle_registrar', 'automotive.vehicles.read'),
  ('automotive_vehicle_registrar', 'automotive.vehicles.create'),
  ('automotive_vehicle_registrar', 'automotive.catalog.read'),
  ('automotive_instagram_editor', 'automotive.admin.access'),
  ('automotive_instagram_editor', 'automotive.vehicles.read'),
  ('automotive_instagram_editor', 'automotive.social_links.manage');

CREATE TABLE platform.panel_access_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES platform.users,
  user_id uuid NOT NULL REFERENCES platform.users,
  organization_id uuid NOT NULL REFERENCES platform.organizations,
  event text NOT NULL CHECK (event IN ('created', 'linked', 'changed')),
  previous_role text,
  previous_active boolean,
  new_role text NOT NULL,
  new_active boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE VIEW platform.panel_assignable_roles AS
SELECT r.key, choices.kind FROM platform.roles r
JOIN (VALUES
  ('automotive_inventory_reader', 'automotive'), ('automotive_inventory_manager', 'automotive'),
  ('automotive_inventory_supervisor', 'automotive'), ('automotive_vehicle_registrar', 'automotive'),
  ('automotive_instagram_editor', 'automotive'), ('martial_arts_owner', 'martial_arts'),
  ('martial_arts_staff', 'martial_arts'), ('martial_arts_instructor', 'martial_arts'),
  ('martial_arts_finance', 'martial_arts')
) AS choices(role_key, kind) ON choices.role_key=r.key;

CREATE FUNCTION platform.manage_panel_access(
  actor_session uuid, scope_id uuid, action text, target_id uuid,
  target_email text, target_name text, target_hash text, target_role text, target_active boolean
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor uuid;
  subject uuid;
  old_role text;
  old_active boolean;
BEGIN
  SELECT s.user_id INTO actor FROM platform.sessions s
  JOIN platform.users u ON u.id=s.user_id AND u.is_active
  JOIN platform.platform_administrators a ON a.user_id=s.user_id
  WHERE s.id=actor_session AND s.revoked_at IS NULL AND s.expires_at > now()
  FOR SHARE OF s, u, a;
  IF actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM platform.organizations o JOIN platform.panel_assignable_roles r ON r.kind=o.kind
    WHERE o.id=scope_id AND r.key=target_role
  ) THEN RAISE EXCEPTION 'Invalid scope or role' USING ERRCODE='22023'; END IF;

  IF action='created' THEN
    INSERT INTO platform.users (email, name, password_hash)
    VALUES (target_email, target_name, target_hash) RETURNING id INTO subject;
  ELSIF action='linked' OR action='changed' THEN
    SELECT u.id INTO subject FROM platform.users u
      WHERE (CASE WHEN action='linked' THEN u.email=target_email ELSE u.id=target_id END)
        AND u.id<>actor AND NOT EXISTS (SELECT 1 FROM platform.platform_administrators a WHERE a.user_id=u.id)
      FOR UPDATE;
    IF subject IS NULL THEN RAISE EXCEPTION 'User unavailable' USING ERRCODE='P0002'; END IF;
  ELSE
    RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';
  END IF;

  IF action='changed' THEN
    SELECT m.role_key,m.is_active INTO old_role,old_active FROM platform.memberships m
      WHERE m.user_id=subject AND m.organization_id=scope_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Membership unavailable' USING ERRCODE='P0002'; END IF;
    IF (old_role,old_active) IS NOT DISTINCT FROM (target_role,target_active) THEN RETURN; END IF;
    UPDATE platform.memberships SET role_key=target_role,is_active=target_active
      WHERE user_id=subject AND organization_id=scope_id;
  ELSE
    INSERT INTO platform.memberships (user_id,organization_id,role_key) VALUES (subject,scope_id,target_role);
    target_active := true;
  END IF;
  INSERT INTO platform.panel_access_events
    (actor_id,user_id,organization_id,event,previous_role,previous_active,new_role,new_active)
    VALUES (actor,subject,scope_id,action,old_role,old_active,target_role,target_active);
END $$;

REVOKE ALL ON FUNCTION platform.manage_panel_access(uuid,uuid,text,uuid,text,text,text,text,boolean) FROM PUBLIC;
DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'platform_core_test' THEN 'platform_core_runtime_test' ELSE 'platform_core_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT ON platform.panel_assignable_roles TO %I',runtime_name);
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON platform.panel_access_events, platform.panel_assignable_roles FROM %I',runtime_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION platform.manage_panel_access(uuid,uuid,text,uuid,text,text,text,text,boolean) TO %I',runtime_name);
END $$;
