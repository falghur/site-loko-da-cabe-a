ALTER TABLE platform.portal_invitation_access ADD COLUMN contract_access boolean NOT NULL DEFAULT false;
ALTER TABLE platform.portal_access ADD COLUMN contract_access boolean NOT NULL DEFAULT false;
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT conrelid::regclass AS relation, conname FROM pg_constraint
    WHERE contype='c' AND conrelid IN ('platform.portal_invitation_access'::regclass, 'platform.portal_access'::regclass)
      AND pg_get_constraintdef(oid) LIKE '%access_kind%' AND pg_get_constraintdef(oid) LIKE '%personal_access%'
      AND pg_get_constraintdef(oid) LIKE '%student_id%'
  LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.relation,item.conname); END LOOP;
END $$;
ALTER TABLE platform.portal_invitation_access ADD CONSTRAINT portal_invitation_scope_shape CHECK (
  (access_kind='student' AND student_id IS NOT NULL AND guardian_id IS NULL AND personal_access) OR
  (access_kind='guardian' AND student_id IS NULL AND NOT personal_access AND NOT academic_access AND NOT financial_access AND NOT contract_access) OR
  (access_kind='guardian' AND student_id IS NOT NULL AND guardian_id IS NOT NULL AND (personal_access OR academic_access OR financial_access OR contract_access) AND relationship_verified_at IS NOT NULL) OR
  (access_kind='payer' AND student_id IS NULL AND guardian_id IS NULL AND NOT personal_access AND NOT academic_access AND NOT financial_access AND NOT contract_access) OR
  (access_kind='payer' AND student_id IS NOT NULL AND guardian_id IS NOT NULL AND NOT personal_access AND NOT academic_access AND financial_access AND NOT contract_access AND relationship_verified_at IS NOT NULL)
);
ALTER TABLE platform.portal_access ADD CONSTRAINT portal_access_scope_shape CHECK (
  (access_kind='student' AND student_id IS NOT NULL AND guardian_id IS NULL AND personal_access) OR
  (access_kind='guardian' AND student_id IS NULL AND NOT personal_access AND NOT academic_access AND NOT financial_access AND NOT contract_access) OR
  (access_kind='guardian' AND student_id IS NOT NULL AND guardian_id IS NOT NULL AND (personal_access OR academic_access OR financial_access OR contract_access)) OR
  (access_kind='payer' AND student_id IS NULL AND guardian_id IS NULL AND NOT personal_access AND NOT academic_access AND NOT financial_access AND NOT contract_access) OR
  (access_kind='payer' AND student_id IS NOT NULL AND guardian_id IS NOT NULL AND NOT personal_access AND NOT academic_access AND financial_access AND NOT contract_access)
);
ALTER TABLE platform.portal_invitation_access ADD CONSTRAINT portal_invitation_contract_scope CHECK (NOT contract_access OR (access_kind IN ('student','guardian') AND student_id IS NOT NULL AND NOT child_account_authorized));
ALTER TABLE platform.portal_access ADD CONSTRAINT portal_contract_scope CHECK (NOT contract_access OR (access_kind IN ('student','guardian') AND student_id IS NOT NULL AND NOT child_account_authorized));

CREATE OR REPLACE FUNCTION platform.activate_portal_invitation(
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
        personal_access, academic_access, financial_access, contract_access, child_account_authorized,
        verified_by, verified_at, created_by, updated_by
      ) VALUES (
        access_item.organization_id, subject_id, access_item.access_kind, access_item.student_id, access_item.guardian_id,
        access_item.personal_access, access_item.academic_access, access_item.financial_access, access_item.contract_access, access_item.child_account_authorized,
        COALESCE(access_item.relationship_verified_by, invitation.identity_verified_by),
        COALESCE(access_item.relationship_verified_at, invitation.identity_verified_at),
        invitation.created_by, invitation.created_by
      ) RETURNING id INTO access_row_id;
    ELSE
      UPDATE platform.portal_access SET
        personal_access = personal_access OR access_item.personal_access,
        academic_access = academic_access OR access_item.academic_access,
        financial_access = financial_access OR access_item.financial_access,
        contract_access = contract_access OR access_item.contract_access,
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
