ALTER TABLE platform.automotive_leads DROP CONSTRAINT automotive_leads_check;
ALTER TABLE platform.automotive_leads ADD CONSTRAINT automotive_leads_vehicle_snapshot_check
  CHECK ((vehicle_id IS NOT NULL OR related_vehicle_id IS NOT NULL) = (vehicle_snapshot IS NOT NULL));
