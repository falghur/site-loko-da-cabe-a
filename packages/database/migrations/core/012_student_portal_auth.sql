ALTER TABLE platform.users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE platform.users DROP CONSTRAINT users_email_normalized;
ALTER TABLE platform.users ADD CONSTRAINT users_email_normalized
  CHECK (email IS NULL OR (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254));
ALTER TABLE platform.users ADD COLUMN username text;
ALTER TABLE platform.users ADD CONSTRAINT users_username_normalized
  CHECK (username IS NULL OR (username = lower(btrim(username)) AND username ~ '^[a-z0-9][a-z0-9._-]{2,39}$'));
CREATE UNIQUE INDEX users_username_unique ON platform.users (username) WHERE username IS NOT NULL;

ALTER TABLE platform.sessions ADD COLUMN audience text NOT NULL DEFAULT 'admin'
  CHECK (audience IN ('admin', 'martial_portal'));

INSERT INTO platform.permissions (key) VALUES ('martial_arts.portal.manage') ON CONFLICT DO NOTHING;
INSERT INTO platform.role_permissions (role_key, permission_key)
SELECT 'martial_arts_owner', 'martial_arts.portal.manage'
WHERE EXISTS (SELECT 1 FROM platform.roles WHERE key = 'martial_arts_owner')
ON CONFLICT DO NOTHING;

CREATE TABLE platform.portal_accounts (
  organization_id uuid NOT NULL REFERENCES platform.organizations(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  suspended_at timestamptz,
  suspended_by uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  PRIMARY KEY (organization_id, user_id),
  CHECK ((status = 'suspended') = (suspended_at IS NOT NULL AND suspended_by IS NOT NULL))
);
CREATE INDEX portal_accounts_by_user ON platform.portal_accounts (user_id, organization_id, status);

CREATE TABLE platform.portal_invitations (
  organization_id uuid NOT NULL REFERENCES platform.organizations(id) ON DELETE RESTRICT,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  purpose text NOT NULL CHECK (purpose IN ('activation', 'recovery')),
  recipient_name text NOT NULL CHECK (length(btrim(recipient_name)) BETWEEN 1 AND 120),
  recipient_email text CHECK (recipient_email IS NULL OR (recipient_email = lower(btrim(recipient_email)) AND length(recipient_email) BETWEEN 3 AND 254)),
  recipient_username text CHECK (recipient_username IS NULL OR (recipient_username = lower(btrim(recipient_username)) AND recipient_username ~ '^[a-z0-9][a-z0-9._-]{2,39}$')),
  target_user_id uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  token_digest char(64) NOT NULL UNIQUE CHECK (token_digest ~ '^[a-f0-9]{64}$'),
  created_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  identity_verified_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  identity_verified_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  consumed_by uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, target_user_id) REFERENCES platform.portal_accounts(organization_id, user_id) ON DELETE RESTRICT,
  CHECK (expires_at > created_at),
  CHECK ((recipient_email IS NOT NULL) OR (recipient_username IS NOT NULL)),
  CHECK ((purpose = 'activation' AND target_user_id IS NULL) OR (purpose = 'recovery' AND target_user_id IS NOT NULL)),
  CHECK ((consumed_at IS NULL) = (consumed_by IS NULL)),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);
CREATE INDEX portal_invitations_status ON platform.portal_invitations (organization_id, created_at DESC, id DESC);
CREATE INDEX portal_invitations_target ON platform.portal_invitations (organization_id, target_user_id, created_at DESC)
  WHERE purpose = 'recovery';

CREATE TABLE platform.portal_invitation_access (
  organization_id uuid NOT NULL,
  invitation_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  access_kind text NOT NULL CHECK (access_kind IN ('student', 'guardian', 'payer')),
  student_id uuid,
  guardian_id uuid,
  personal_access boolean NOT NULL DEFAULT false,
  academic_access boolean NOT NULL DEFAULT false,
  financial_access boolean NOT NULL DEFAULT false,
  child_account_authorized boolean NOT NULL DEFAULT false,
  relationship_verified_by uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  relationship_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, invitation_id, id),
  FOREIGN KEY (organization_id, invitation_id) REFERENCES platform.portal_invitations(organization_id, id) ON DELETE RESTRICT,
  CHECK ((relationship_verified_by IS NULL) = (relationship_verified_at IS NULL)),
  CHECK (NOT child_account_authorized OR access_kind = 'student'),
  CHECK (NOT child_account_authorized OR NOT financial_access),
  CHECK (
    (access_kind = 'student' AND student_id IS NOT NULL AND guardian_id IS NULL AND personal_access)
    OR (access_kind = 'guardian' AND student_id IS NULL AND NOT personal_access AND NOT academic_access AND NOT financial_access)
    OR (access_kind = 'guardian' AND student_id IS NOT NULL AND guardian_id IS NOT NULL
      AND (personal_access OR academic_access OR financial_access) AND relationship_verified_at IS NOT NULL)
    OR (access_kind = 'payer' AND student_id IS NULL AND guardian_id IS NULL
      AND NOT personal_access AND NOT academic_access AND NOT financial_access)
    OR (access_kind = 'payer' AND student_id IS NOT NULL AND guardian_id IS NOT NULL
      AND NOT personal_access AND NOT academic_access AND financial_access AND relationship_verified_at IS NOT NULL)
  )
);
CREATE INDEX portal_invitation_access_by_invitation ON platform.portal_invitation_access (organization_id, invitation_id);

CREATE TABLE platform.portal_access (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  access_kind text NOT NULL CHECK (access_kind IN ('student', 'guardian', 'payer')),
  student_id uuid,
  guardian_id uuid,
  personal_access boolean NOT NULL DEFAULT false,
  academic_access boolean NOT NULL DEFAULT false,
  financial_access boolean NOT NULL DEFAULT false,
  child_account_authorized boolean NOT NULL DEFAULT false,
  verified_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  verified_at timestamptz NOT NULL,
  created_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL REFERENCES platform.users(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, user_id) REFERENCES platform.portal_accounts(organization_id, user_id) ON DELETE RESTRICT,
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CHECK (NOT child_account_authorized OR access_kind = 'student'),
  CHECK (NOT child_account_authorized OR NOT financial_access),
  CHECK (
    (access_kind = 'student' AND student_id IS NOT NULL AND guardian_id IS NULL AND personal_access)
    OR (access_kind = 'guardian' AND student_id IS NULL AND NOT personal_access AND NOT academic_access AND NOT financial_access)
    OR (access_kind = 'guardian' AND student_id IS NOT NULL AND guardian_id IS NOT NULL
      AND (personal_access OR academic_access OR financial_access))
    OR (access_kind = 'payer' AND student_id IS NULL AND guardian_id IS NULL
      AND NOT personal_access AND NOT academic_access AND NOT financial_access)
    OR (access_kind = 'payer' AND student_id IS NOT NULL AND guardian_id IS NOT NULL
      AND NOT personal_access AND NOT academic_access AND financial_access)
  )
);
CREATE UNIQUE INDEX portal_access_identity_active ON platform.portal_access
  (organization_id, user_id, access_kind, student_id, guardian_id) NULLS NOT DISTINCT WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX portal_access_student_owner ON platform.portal_access (organization_id, student_id)
  WHERE access_kind = 'student' AND revoked_at IS NULL;
CREATE UNIQUE INDEX portal_access_guardian_owner ON platform.portal_access (organization_id, guardian_id)
  WHERE access_kind = 'guardian' AND student_id IS NULL AND guardian_id IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX portal_access_by_user ON platform.portal_access (organization_id, user_id, student_id) WHERE revoked_at IS NULL;

CREATE TABLE platform.portal_access_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES platform.organizations(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES platform.users(id) ON DELETE RESTRICT,
  invitation_id uuid,
  access_id uuid,
  event_type text NOT NULL CHECK (event_type IN (
    'invitation_created', 'invitation_revoked', 'invitation_activated', 'recovery_created', 'recovery_completed',
    'access_revoked', 'account_suspended', 'account_restored', 'sessions_revoked', 'password_changed'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, invitation_id) REFERENCES platform.portal_invitations(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, access_id) REFERENCES platform.portal_access(organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX portal_access_events_scope ON platform.portal_access_events (organization_id, created_at DESC, id DESC);

CREATE FUNCTION platform.revoke_portal_account_sessions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'suspended' THEN
    UPDATE platform.sessions SET revoked_at = now()
    WHERE user_id = NEW.user_id AND organization_id = NEW.organization_id
      AND audience = 'martial_portal' AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER revoke_suspended_portal_sessions AFTER UPDATE OF status ON platform.portal_accounts
FOR EACH ROW EXECUTE FUNCTION platform.revoke_portal_account_sessions();

CREATE FUNCTION platform.activate_portal_invitation(
  target_organization uuid, target_token_digest text, expected_user_id uuid, expected_password_hash text,
  new_password_hash text, new_session_id uuid, new_session_token_hash text, new_session_csrf_hash text
) RETURNS TABLE(result_user_id uuid, result_name text, result_email text, result_username text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  invitation platform.portal_invitations%ROWTYPE;
  email_user_id uuid;
  username_user_id uuid;
  subject_id uuid;
  current_hash text;
  user_is_active boolean;
  account_status text;
  access_item record;
  access_row_id uuid;
BEGIN
  SELECT * INTO invitation FROM platform.portal_invitations
  WHERE organization_id = target_organization AND token_digest = target_token_digest AND purpose = 'activation'
  FOR UPDATE;
  IF NOT FOUND OR invitation.expires_at <= now() OR invitation.consumed_at IS NOT NULL OR invitation.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM platform.portal_invitation_access WHERE organization_id = invitation.organization_id AND invitation_id = invitation.id) THEN
    RAISE EXCEPTION 'Invitation has no access scope' USING ERRCODE = '22023';
  END IF;

  email_user_id := NULL;
  username_user_id := NULL;
  IF invitation.recipient_email IS NOT NULL THEN
    SELECT id, password_hash INTO email_user_id, current_hash FROM platform.users WHERE email = invitation.recipient_email FOR UPDATE;
  END IF;
  IF invitation.recipient_username IS NOT NULL THEN
    SELECT id, password_hash INTO username_user_id, current_hash FROM platform.users WHERE username = invitation.recipient_username FOR UPDATE;
  END IF;
  IF email_user_id IS NOT NULL AND username_user_id IS NOT NULL AND email_user_id <> username_user_id THEN
    RAISE EXCEPTION 'Invitation identity mismatch' USING ERRCODE = '23505';
  END IF;
  subject_id := COALESCE(email_user_id, username_user_id);
  IF subject_id IS NULL THEN
    IF expected_user_id IS NOT NULL OR expected_password_hash IS NOT NULL OR new_password_hash IS NULL
      OR new_password_hash NOT LIKE '$argon2id$%' THEN
      RAISE EXCEPTION 'Invalid activation credentials' USING ERRCODE = '22023';
    END IF;
    INSERT INTO platform.users (email, username, name, password_hash)
      VALUES (invitation.recipient_email, invitation.recipient_username, invitation.recipient_name, new_password_hash)
      RETURNING id INTO subject_id;
  ELSE
    SELECT password_hash, is_active INTO current_hash, user_is_active FROM platform.users WHERE id = subject_id FOR UPDATE;
    IF subject_id IS DISTINCT FROM expected_user_id OR current_hash IS DISTINCT FROM expected_password_hash
      OR new_password_hash IS NOT NULL OR user_is_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Existing account authentication failed' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO platform.portal_accounts (organization_id, user_id, status, created_by, updated_by)
    VALUES (invitation.organization_id, subject_id, 'active', invitation.created_by, invitation.created_by)
    ON CONFLICT (organization_id, user_id) DO NOTHING;
  SELECT status INTO account_status FROM platform.portal_accounts
    WHERE organization_id = invitation.organization_id AND user_id = subject_id FOR UPDATE;
  IF account_status <> 'active' THEN RAISE EXCEPTION 'Portal account suspended' USING ERRCODE = '42501'; END IF;

  FOR access_item IN SELECT * FROM platform.portal_invitation_access
    WHERE organization_id = invitation.organization_id AND invitation_id = invitation.id ORDER BY id
  LOOP
    SELECT id, user_id INTO access_row_id, email_user_id FROM platform.portal_access
      WHERE organization_id = access_item.organization_id AND access_kind = access_item.access_kind
        AND student_id IS NOT DISTINCT FROM access_item.student_id AND guardian_id IS NOT DISTINCT FROM access_item.guardian_id
        AND revoked_at IS NULL FOR UPDATE;
    IF access_row_id IS NOT NULL AND email_user_id <> subject_id THEN
      RAISE EXCEPTION 'Access identity already assigned' USING ERRCODE = '23505';
    END IF;
    IF access_row_id IS NULL THEN
      INSERT INTO platform.portal_access (
        organization_id, user_id, access_kind, student_id, guardian_id,
        personal_access, academic_access, financial_access, child_account_authorized,
        verified_by, verified_at, created_by, updated_by
      ) VALUES (
        access_item.organization_id, subject_id, access_item.access_kind, access_item.student_id, access_item.guardian_id,
        access_item.personal_access, access_item.academic_access, access_item.financial_access, access_item.child_account_authorized,
        COALESCE(access_item.relationship_verified_by, invitation.identity_verified_by),
        COALESCE(access_item.relationship_verified_at, invitation.identity_verified_at),
        invitation.created_by, invitation.created_by
      ) RETURNING id INTO access_row_id;
    ELSE
      UPDATE platform.portal_access SET
        personal_access = personal_access OR access_item.personal_access,
        academic_access = academic_access OR access_item.academic_access,
        financial_access = financial_access OR access_item.financial_access,
        child_account_authorized = child_account_authorized OR access_item.child_account_authorized,
        verified_by = COALESCE(access_item.relationship_verified_by, invitation.identity_verified_by),
        verified_at = COALESCE(access_item.relationship_verified_at, invitation.identity_verified_at),
        updated_by = invitation.created_by, updated_at = now()
      WHERE organization_id = access_item.organization_id AND id = access_row_id;
    END IF;
    INSERT INTO platform.portal_access_events (organization_id, actor_id, user_id, invitation_id, access_id, event_type)
      VALUES (invitation.organization_id, subject_id, subject_id, invitation.id, access_row_id, 'invitation_activated');
  END LOOP;

  UPDATE platform.portal_invitations SET consumed_at = now(), consumed_by = subject_id
    WHERE organization_id = invitation.organization_id AND id = invitation.id;
  INSERT INTO platform.sessions (id, user_id, token_hash, csrf_token_hash, organization_id, expires_at, audience)
    VALUES (new_session_id, subject_id, new_session_token_hash, new_session_csrf_hash,
      invitation.organization_id, now() + interval '8 hours', 'martial_portal');
  RETURN QUERY SELECT u.id, u.name, u.email, u.username FROM platform.users u WHERE u.id = subject_id;
END $$;

CREATE FUNCTION platform.change_portal_password(target_session_id uuid, expected_hash text, replacement_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE subject_id uuid; scope_id uuid; current_hash text;
BEGIN
  IF replacement_hash IS NULL OR replacement_hash NOT LIKE '$argon2id$%' THEN
    RAISE EXCEPTION 'Invalid password hash' USING ERRCODE = '22023';
  END IF;
  SELECT s.user_id, s.organization_id INTO subject_id, scope_id FROM platform.sessions s
  JOIN platform.users u ON u.id = s.user_id AND u.is_active
  JOIN platform.portal_accounts a ON a.organization_id = s.organization_id AND a.user_id = s.user_id AND a.status = 'active'
  WHERE s.id = target_session_id AND s.audience = 'martial_portal' AND s.revoked_at IS NULL AND s.expires_at > now()
  FOR UPDATE OF s, u, a;
  IF subject_id IS NULL THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE = '42501'; END IF;
  SELECT password_hash INTO current_hash FROM platform.users WHERE id = subject_id FOR UPDATE;
  IF current_hash IS DISTINCT FROM expected_hash THEN RAISE EXCEPTION 'Password changed concurrently' USING ERRCODE = '40001'; END IF;
  UPDATE platform.users SET password_hash = replacement_hash, updated_at = now() WHERE id = subject_id;
  INSERT INTO platform.portal_access_events (organization_id, actor_id, user_id, event_type)
    VALUES (scope_id, subject_id, subject_id, 'password_changed');
END $$;

CREATE FUNCTION platform.complete_portal_recovery(target_organization uuid, target_token_digest text, replacement_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE invitation platform.portal_invitations%ROWTYPE; account_status text;
BEGIN
  IF replacement_hash IS NULL OR replacement_hash NOT LIKE '$argon2id$%' THEN
    RAISE EXCEPTION 'Invalid password hash' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO invitation FROM platform.portal_invitations
  WHERE organization_id = target_organization AND token_digest = target_token_digest AND purpose = 'recovery'
  FOR UPDATE;
  IF NOT FOUND OR invitation.expires_at <= now() OR invitation.consumed_at IS NOT NULL OR invitation.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Recovery unavailable' USING ERRCODE = 'P0002';
  END IF;
  SELECT status INTO account_status FROM platform.portal_accounts
    WHERE organization_id = invitation.organization_id AND user_id = invitation.target_user_id FOR UPDATE;
  IF account_status <> 'active' THEN RAISE EXCEPTION 'Portal account unavailable' USING ERRCODE = '42501'; END IF;
  UPDATE platform.users SET password_hash = replacement_hash, updated_at = now()
    WHERE id = invitation.target_user_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Portal account unavailable' USING ERRCODE = '42501'; END IF;
  UPDATE platform.portal_invitations SET consumed_at = now(), consumed_by = invitation.target_user_id
    WHERE organization_id = invitation.organization_id AND id = invitation.id;
  INSERT INTO platform.portal_access_events (organization_id, actor_id, user_id, invitation_id, event_type)
    VALUES (invitation.organization_id, invitation.created_by, invitation.target_user_id, invitation.id, 'recovery_completed');
END $$;

REVOKE ALL ON FUNCTION platform.activate_portal_invitation(uuid, text, uuid, text, text, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.change_portal_password(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.complete_portal_recovery(uuid, text, text) FROM PUBLIC;

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'platform_core_test' THEN 'platform_core_runtime_test' ELSE 'platform_core_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.portal_accounts, platform.portal_invitations, platform.portal_invitation_access, platform.portal_access TO %I', runtime_name);
  EXECUTE format('GRANT SELECT, INSERT ON platform.portal_access_events TO %I', runtime_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION platform.activate_portal_invitation(uuid, text, uuid, text, text, uuid, text, text) TO %I', runtime_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION platform.change_portal_password(uuid, text, text) TO %I', runtime_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION platform.complete_portal_recovery(uuid, text, text) TO %I', runtime_name);
  EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE platform.portal_access_events_id_seq TO %I', runtime_name);
END $$;
