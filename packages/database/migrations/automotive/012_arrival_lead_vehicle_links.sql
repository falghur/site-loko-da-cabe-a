ALTER TABLE platform.automotive_leads ADD COLUMN related_vehicle_id uuid;
ALTER TABLE platform.automotive_leads ADD CONSTRAINT automotive_lead_related_vehicle_fk
  FOREIGN KEY (organization_id,related_vehicle_id) REFERENCES platform.vehicles (organization_id,id) ON DELETE RESTRICT;
CREATE INDEX automotive_leads_related_vehicle ON platform.automotive_leads (organization_id,related_vehicle_id,created_at DESC)
  WHERE related_vehicle_id IS NOT NULL;
ALTER TABLE platform.automotive_lead_events DROP CONSTRAINT automotive_lead_events_event_type_check;
ALTER TABLE platform.automotive_lead_events ADD CONSTRAINT automotive_lead_events_event_type_check
  CHECK (event_type IN ('submitted','status_changed','observations_changed','arrival_converted'));
