import { sql } from "@platform/database";
import type { Transaction } from "./persistence.js";

// Call under the organization Radar lock so an opt-out and a dispatch cannot overlap.
export async function suppressRadarRecipient(tx: Transaction, org: string, recipientKey: string) {
  await tx.execute(sql`INSERT INTO platform.vehicle_radar_suppressions (organization_id,recipient_key)
    VALUES (${org},${recipientKey}) ON CONFLICT (organization_id,recipient_key) DO UPDATE SET suppressed_at=now()`);
  await tx.execute(sql`WITH cancelled AS (
    UPDATE platform.vehicle_radar_interests SET state='cancelled',opted_out_at=now(),updated_at=now()
    WHERE organization_id=${org} AND recipient_key=${recipientKey} AND state IN ('active','paused','pending_verification')
    RETURNING id
  ) UPDATE platform.vehicle_radar_matches SET current_match=false
    WHERE organization_id=${org} AND interest_id IN (SELECT id FROM cancelled)`);
  await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='suppressed'
    WHERE organization_id=${org} AND recipient_key=${recipientKey}
      AND state IN ('held_integration_disabled','pending_approval','queued')`);
}
