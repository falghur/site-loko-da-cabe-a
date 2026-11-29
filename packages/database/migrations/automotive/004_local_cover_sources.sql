ALTER TABLE platform.vehicle_verified_covers
  DROP CONSTRAINT vehicle_verified_covers_src_check,
  ADD CONSTRAINT vehicle_verified_covers_src_check CHECK (
    src ~ '^https://[^[:space:]]+$' OR
    src = '/public/automotive/vehicles/' || vehicle_id || '/photos/' || id || '/main?organization=' || organization_id
  );

DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
  EXECUTE format('GRANT INSERT, DELETE, UPDATE (alt) ON platform.vehicle_verified_covers TO %I', runtime_name);
END $$;
