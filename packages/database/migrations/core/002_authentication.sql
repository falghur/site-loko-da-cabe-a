ALTER TABLE platform.organizations ADD COLUMN kind text CHECK (kind IN ('automotive','martial_arts'));
ALTER TABLE platform.memberships ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE platform.sessions ADD COLUMN organization_id uuid REFERENCES platform.organizations(id);
CREATE TABLE platform.platform_administrators (
  user_id uuid PRIMARY KEY REFERENCES platform.users(id)
);
CREATE TABLE platform.login_limits (
  key_hash text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts > 0),
  opened_at timestamptz NOT NULL
);
CREATE TABLE platform.legacy_account_imports (
  user_id uuid PRIMARY KEY REFERENCES platform.users(id),
  organization_id uuid NOT NULL REFERENCES platform.organizations(id),
  imported_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform.roles (key) VALUES ('organization_admin'), ('member');
INSERT INTO platform.permissions (key) VALUES ('automotive.admin.access');
INSERT INTO platform.role_permissions (role_key, permission_key)
VALUES ('organization_admin', 'automotive.admin.access');

-- Runtime can read assignments but only the operator may change them.
DO $$
DECLARE runtime_name text;
BEGIN
  runtime_name := CASE WHEN current_database() = 'platform_core_test'
    THEN 'platform_core_runtime_test' ELSE 'platform_core_runtime' END;
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON platform.users, platform.organizations,
    platform.memberships, platform.roles, platform.permissions, platform.role_permissions,
    platform.platform_administrators, platform.legacy_account_imports FROM %I', runtime_name);
END $$;

CREATE FUNCTION platform.revoke_user_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE platform.sessions SET revoked_at = now() WHERE user_id = OLD.id AND revoked_at IS NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER revoke_changed_user_sessions AFTER UPDATE OF is_active, password_hash ON platform.users
FOR EACH ROW WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.password_hash IS DISTINCT FROM NEW.password_hash)
EXECUTE FUNCTION platform.revoke_user_sessions();

CREATE FUNCTION platform.revoke_membership_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE platform.sessions SET revoked_at = now()
  WHERE user_id = OLD.user_id AND organization_id = OLD.organization_id AND revoked_at IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER revoke_updated_membership_sessions AFTER UPDATE ON platform.memberships
FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION platform.revoke_membership_sessions();
CREATE TRIGGER revoke_deleted_membership_sessions AFTER DELETE ON platform.memberships
FOR EACH ROW EXECUTE FUNCTION platform.revoke_membership_sessions();

CREATE FUNCTION platform.revoke_permission_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE platform.sessions s SET revoked_at = now()
  FROM platform.memberships m
  WHERE s.user_id = m.user_id AND s.organization_id = m.organization_id
    AND m.role_key = OLD.role_key AND s.revoked_at IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER revoke_changed_permission_sessions AFTER UPDATE OR DELETE ON platform.role_permissions
FOR EACH ROW EXECUTE FUNCTION platform.revoke_permission_sessions();
