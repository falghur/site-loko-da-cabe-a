CREATE TABLE platform.visit_vehicles(
 organization_id uuid NOT NULL, appointment_id uuid NOT NULL, vehicle_id uuid NOT NULL,
 slug text NOT NULL, PRIMARY KEY(organization_id,appointment_id,vehicle_id),
 FOREIGN KEY(organization_id,appointment_id) REFERENCES platform.visit_appointments(organization_id,id),
 FOREIGN KEY(organization_id,vehicle_id) REFERENCES platform.vehicles(organization_id,id)
);
DO $$
DECLARE role_name text := CASE current_database() WHEN 'automotive_test' THEN 'platform_automotive_runtime_test' ELSE 'platform_automotive_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT ON platform.visit_vehicles TO %I',role_name);
END $$;
