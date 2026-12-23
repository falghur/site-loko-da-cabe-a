import { metaWhatsAppConfig } from "./meta-whatsapp.js";
import { sql } from "@platform/database";
import type { DatabaseService } from "../../../core/database/database.service.js";
import { matchVehicle, type RadarCriteria, type RadarVehicle } from "./matching.js";

type Db = DatabaseService["connections"]["automotive"]["db"];
export type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const projection = sql`v.id, v.slug, EXISTS(SELECT 1 FROM platform.commercial_current c WHERE c.organization_id=v.organization_id AND c.kind='price' AND c.id=v.id
 AND c.payload->>'published'='true' AND (c.payload->>'previous')::bigint>v.price_cents AND (c.payload->>'next')::bigint=v.price_cents) AS reduced, v.category_key AS category, b.name AS brand, m.name AS model,
  v.version, v.model_year AS "modelYear", to_jsonb(v.price_cents) AS price,
  v.mileage, v.transmission, v.fuel, v.body_type AS "bodyType",
  v.publication_status AS publication, v.commercial_status AS status, v.archived_at AS "archivedAt"`;
export const source = sql`FROM platform.vehicles v
  JOIN platform.vehicle_verified_covers c
    ON c.organization_id=v.organization_id AND c.vehicle_id=v.id AND c.id=v.cover_id
  LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
  LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id`;
export const available = sql`v.publication_status='published' AND v.commercial_status='available' AND v.archived_at IS NULL`;

export type Candidate = RadarVehicle & { id: string; slug: string };
type Interest = {
  id: string;
  criteria: RadarCriteria;
  allow_similar: boolean;
  eligible_recipient: string | null;
};

export async function lockRadar(tx: Transaction, org: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('vehicle-radar:' || ${org}, 0))`);
}

async function storeMatch(tx: Transaction, org: string, interest: string, vehicle: string, match: NonNullable<ReturnType<typeof matchVehicle>>) {
  await tx.execute(sql`INSERT INTO platform.vehicle_radar_matches
    (organization_id,interest_id,vehicle_id,kind,reasons)
    VALUES (${org},${interest},${vehicle},${match.kind},
      ARRAY[${sql.join(match.reasons.map(reason => sql`${reason}`), sql`,`)}]::text[])
    ON CONFLICT (organization_id,interest_id,vehicle_id)
    DO UPDATE SET kind=excluded.kind,reasons=excluded.reasons,current_match=true`);
}

export async function findInitialMatches(tx: Transaction, org: string, interest: string, criteria: RadarCriteria, allowSimilar: boolean) {
  const { rows } = await tx.execute<Candidate>(sql`SELECT ${projection} ${source}
    WHERE v.organization_id=${org} AND v.category_key=${criteria.category} AND ${available}
    ORDER BY v.published_at DESC,v.id`);
  const matches = [];
  for (const vehicle of rows) {
    const match = matchVehicle(criteria, vehicle, allowSimilar);
    if (!match) continue;
    await storeMatch(tx, org, interest, vehicle.id, match);
    const { slug, brand, model, version, price, modelYear } = vehicle;
    matches.push({ slug, brand, model, version, price, modelYear, ...match });
  }
  return matches.sort((a, b) => a.kind.localeCompare(b.kind)).slice(0, 20);
}

export async function reconcileVehicleRadar(tx: Transaction, org: string, vehicleId: string) {
  await lockRadar(tx, org);
  const config = metaWhatsAppConfig();
  const controls = config?.organization === org ? (await tx.execute<{approval_mode:string;exact_enabled:boolean;similar_enabled:boolean}>(sql`
    SELECT approval_mode,exact_enabled,similar_enabled FROM platform.vehicle_radar_delivery_settings
    WHERE organization_id=${org} AND enabled AND NOT emergency_stop`)).rows[0] : undefined;
  const { rows: [vehicle] } = await tx.execute<Candidate>(sql`SELECT ${projection} ${source}
    WHERE v.organization_id=${org} AND v.id=${vehicleId} AND ${available}`);
  const { rows: previous } = await tx.execute<{ interest_id: string }>(sql`
    UPDATE platform.vehicle_radar_matches SET current_match=false
    WHERE organization_id=${org} AND vehicle_id=${vehicleId} AND current_match
    RETURNING interest_id`);
  if (vehicle) {
    const { rows } = await tx.execute<Interest>(sql`SELECT id,criteria,allow_similar,
      CASE WHEN state='active' AND phone_verified_at IS NOT NULL AND opted_out_at IS NULL
        THEN recipient_key END AS eligible_recipient
      FROM platform.vehicle_radar_interests WHERE organization_id=${org}
        AND criteria->>'category'=${vehicle.category}
        AND state IN ('pending_verification','active')
        AND (expires_at IS NULL OR expires_at>now())
      ORDER BY created_at,id`);
    const existing = new Set(previous.map(match => match.interest_id));
    for (const interest of rows) {
      const match = matchVehicle(interest.criteria, vehicle, interest.allow_similar);
      if (!match) continue;
      await storeMatch(tx, org, interest.id, vehicleId, match);
      if (interest.eligible_recipient && !existing.has(interest.id)) {
        const enabled = match.kind === "EXACT" ? controls?.exact_enabled : controls?.similar_enabled;
        const state = !enabled ? "held_integration_disabled" : controls?.approval_mode === "automatic" ? "queued" : "pending_approval";
        await tx.execute(sql`INSERT INTO platform.vehicle_radar_outbox
          (organization_id,recipient_key,vehicle_id,interest_id,state)
          VALUES (${org},${interest.eligible_recipient},${vehicleId},${interest.id},${state})
          ON CONFLICT (organization_id,recipient_key,vehicle_id) DO UPDATE
          SET state=excluded.state,interest_id=excluded.interest_id
          WHERE vehicle_radar_outbox.state='cancelled'
            AND vehicle_radar_outbox.provider_message_id IS NULL
            AND vehicle_radar_outbox.attempts=0`);
      }
    }
  }
  await tx.execute(sql`UPDATE platform.vehicle_radar_outbox o SET state='cancelled'
    WHERE o.organization_id=${org} AND o.vehicle_id=${vehicleId} AND o.state IN ('held_integration_disabled','queued','pending_approval')
      AND NOT EXISTS (
        SELECT 1 FROM platform.vehicle_radar_matches m JOIN platform.vehicle_radar_interests i
          ON i.organization_id=m.organization_id AND i.id=m.interest_id
        WHERE m.organization_id=o.organization_id AND m.vehicle_id=o.vehicle_id AND m.current_match
          AND i.recipient_key=o.recipient_key AND i.state='active' AND i.phone_verified_at IS NOT NULL
          AND i.opted_out_at IS NULL AND (i.expires_at IS NULL OR i.expires_at>now())
      )`);
}
