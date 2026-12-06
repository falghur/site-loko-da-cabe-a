DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'platform_core_test' THEN 'platform_core_runtime_test' ELSE 'platform_core_runtime' END;
BEGIN
  EXECUTE format(
    'REVOKE ALL PRIVILEGES ON TABLE platform.demo_seed_records, platform.demo_seed_runs FROM %I',
    runtime_name
  );
END $$;
