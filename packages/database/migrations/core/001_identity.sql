CREATE TABLE platform.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_normalized CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT users_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT users_password_phc CHECK (password_hash LIKE '$argon2id$%')
);
CREATE TABLE platform.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);
CREATE TABLE platform.roles (key text PRIMARY KEY);
CREATE TABLE platform.permissions (key text PRIMARY KEY);
CREATE TABLE platform.role_permissions (
  role_key text NOT NULL REFERENCES platform.roles(key),
  permission_key text NOT NULL REFERENCES platform.permissions(key),
  PRIMARY KEY (role_key, permission_key)
);
CREATE TABLE platform.memberships (
  user_id uuid NOT NULL REFERENCES platform.users(id),
  organization_id uuid NOT NULL REFERENCES platform.organizations(id),
  role_key text NOT NULL REFERENCES platform.roles(key),
  PRIMARY KEY (user_id, organization_id)
);
CREATE TABLE platform.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES platform.users(id),
  token_hash char(64) NOT NULL UNIQUE,
  csrf_token_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CONSTRAINT sessions_expiration CHECK (expires_at > created_at),
  CONSTRAINT sessions_revocation CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  CONSTRAINT sessions_hashes CHECK (token_hash ~ '^[a-f0-9]{64}$' AND csrf_token_hash ~ '^[a-f0-9]{64}$')
);
