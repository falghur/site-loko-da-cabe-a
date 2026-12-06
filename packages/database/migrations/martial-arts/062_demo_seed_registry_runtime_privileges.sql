DO $$
DECLARE runtime_name text := CASE current_database()
  WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format(
    'REVOKE ALL PRIVILEGES ON TABLE platform.demo_seed_records, platform.demo_seed_runs FROM %I',
    runtime_name
  );
END $$;
