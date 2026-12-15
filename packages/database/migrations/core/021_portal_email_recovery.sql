-- No backfill: existing addresses have not been confirmed by their owners.
ALTER TABLE platform.portal_accounts
  ADD COLUMN email_verified_at timestamptz,
  ADD COLUMN email_link_digest text UNIQUE CHECK (email_link_digest ~ '^[a-f0-9]{64}$'),
  ADD COLUMN email_link_kind text CHECK (email_link_kind IN ('verify','reset')),
  ADD COLUMN email_link_expires_at timestamptz,
  ADD CONSTRAINT portal_email_link_complete CHECK (
    num_nonnulls(email_link_digest,email_link_kind,email_link_expires_at) IN (0,3)
  );

CREATE FUNCTION platform.invalidate_portal_email_links() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE platform.portal_accounts SET email_link_digest=NULL,email_link_kind=NULL,email_link_expires_at=NULL,
    email_verified_at=CASE WHEN NEW.email IS DISTINCT FROM OLD.email THEN NULL ELSE email_verified_at END
    WHERE user_id=NEW.id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION platform.invalidate_portal_email_links() FROM PUBLIC;
CREATE TRIGGER invalidate_portal_email_links AFTER UPDATE OF email,password_hash,is_active ON platform.users
  FOR EACH ROW WHEN (NEW.email IS DISTINCT FROM OLD.email OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
    OR NEW.is_active IS DISTINCT FROM OLD.is_active)
  EXECUTE FUNCTION platform.invalidate_portal_email_links();

CREATE FUNCTION platform.reset_portal_password_by_email(scope_id uuid, digest_value text, replacement_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE subject_id uuid;
BEGIN
  IF replacement_hash IS NULL OR replacement_hash NOT LIKE '$argon2id$%' THEN
    RAISE EXCEPTION 'Invalid password hash' USING ERRCODE = '22023';
  END IF;
  SELECT u.id INTO subject_id FROM platform.portal_accounts a JOIN platform.users u ON u.id=a.user_id
    WHERE a.organization_id=scope_id AND a.status='active' AND u.is_active AND u.email IS NOT NULL
      AND a.email_verified_at IS NOT NULL AND a.email_link_kind='reset'
      AND a.email_link_digest=digest_value AND a.email_link_expires_at>now()
      AND NOT EXISTS (SELECT 1 FROM platform.memberships m WHERE m.user_id=u.id)
    FOR UPDATE OF u,a;
  IF subject_id IS NULL THEN RETURN NULL; END IF;
  -- The password update also consumes the link through invalidate_portal_email_links.
  UPDATE platform.users SET password_hash=replacement_hash,updated_at=now() WHERE id=subject_id;
  UPDATE platform.sessions SET revoked_at=now() WHERE user_id=subject_id AND revoked_at IS NULL;
  INSERT INTO platform.portal_access_events (organization_id,user_id,event_type)
    VALUES (scope_id,subject_id,'recovery_completed');
  RETURN subject_id;
END $$;
REVOKE ALL ON FUNCTION platform.reset_portal_password_by_email(uuid,text,text) FROM PUBLIC;
DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'platform_core_test' THEN 'platform_core_runtime_test' ELSE 'platform_core_runtime' END;
BEGIN
  EXECUTE format('GRANT EXECUTE ON FUNCTION platform.reset_portal_password_by_email(uuid,text,text) TO %I', runtime_name);
END $$;
