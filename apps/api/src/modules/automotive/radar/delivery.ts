import { randomUUID } from "node:crypto";
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";
import { InventoryAccess } from "../inventory/access.js";
import { matchVehicle, type RadarCriteria } from "./matching.js";
import { MetaWhatsAppTransport, metaWhatsAppConfig } from "./meta-whatsapp.js";
import { available, lockRadar, projection, source, type Candidate, type Transaction } from "./persistence.js";
import type { WhatsAppTransport } from "./whatsapp-transport.js";

type Config = NonNullable<ReturnType<typeof metaWhatsAppConfig>>;
type Job = {
  recipient_key: string; vehicle_id: string; interest_id: string; claim_id: string;
  attempts: number; approved_at: Date | null;
};
type Settings = {
  approval_mode: string; exact_enabled: boolean; similar_enabled: boolean;
  daily_limit: number; monthly_limit: number; budget_cents: number; estimated_cost_cents: number; cooldown_hours: number;
};
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const usage = sql`
  SELECT count(*) FILTER (WHERE reserved_at >=
    (date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))::int AS daily,
    count(*)::int AS monthly, coalesce(sum(estimated_cost_cents),0)::text AS cost
  FROM platform.vehicle_radar_dispatch_reservations
  WHERE organization_id=`;
const month = sql`AND released_at IS NULL AND reserved_at >=
  (date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')`;

@Injectable()
export class RadarDelivery implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(InventoryAccess) private readonly access: InventoryAccess) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick().catch(() => {
      // Never log provider bodies, headers, or personal data.
      process.stderr.write("Falha no ciclo de entrega do Radar.\n");
    }), 15000);
    this.timer.unref();
  }

  onModuleDestroy() { clearInterval(this.timer); }

  private async tick() {
    const config = metaWhatsAppConfig();
    if (this.running || !config || process.env.RADAR_META_LIVE_DELIVERY !== "true") return;
    this.running = true;
    try {
      if (await this.access.publicOrganization(config.organization)) await this.processOne(config, new MetaWhatsAppTransport(config));
    } finally { this.running = false; }
  }

  async processOne(config: Config, transport: WhatsAppTransport) {
    const org = config.organization;
    const db = this.database.connections.automotive.db;
    const job = await db.transaction(async tx => {
      await lockRadar(tx, org);
      await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='ambiguous',failure_code='claim_timeout'
        WHERE organization_id=${org} AND state='dispatching' AND claimed_at<now()-interval '2 minutes'`);
      const settings = await this.controls(tx, org);
      if (!settings) return;
      const { rows: [candidate] } = await tx.execute<Job>(sql`SELECT o.* FROM platform.vehicle_radar_outbox o
        JOIN platform.vehicle_radar_matches m USING (organization_id,interest_id,vehicle_id)
        WHERE o.organization_id=${org} AND o.state='queued' AND o.attempts<3
          AND (o.next_attempt_at IS NULL OR o.next_attempt_at<=now())
          AND (o.approved_at IS NOT NULL OR ${settings.approval_mode}='automatic')
        ORDER BY CASE m.kind WHEN 'EXACT' THEN 0 ELSE 1 END,o.created_at,o.vehicle_id,o.recipient_key
        LIMIT 1 FOR UPDATE OF o SKIP LOCKED`);
      if (!candidate) return;
      const claim = randomUUID();
      const key = candidate.recipient_key;
      const { rows: [totals] } = await tx.execute<{daily:number;monthly:number;cost:string}>(sql`${usage}${org} ${month}`);
      if (totals.daily >= settings.daily_limit || totals.monthly >= settings.monthly_limit ||
        Number(totals.cost) + settings.estimated_cost_cents > settings.budget_cents) return;
      const { rows: [cooldown] } = await tx.execute<{ next: string }>(sql`SELECT (reserved_at + ${settings.cooldown_hours} * interval '1 hour')::text AS next
        FROM platform.vehicle_radar_dispatch_reservations WHERE organization_id=${org} AND recipient_key=${key}
          AND released_at IS NULL AND reserved_at>now()-${settings.cooldown_hours} * interval '1 hour'
        ORDER BY reserved_at DESC LIMIT 1`);
      if (cooldown) {
        await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET next_attempt_at=${cooldown.next}
          WHERE organization_id=${org} AND recipient_key=${key} AND state='queued'`);
        return;
      }
      await tx.execute(sql`INSERT INTO platform.vehicle_radar_dispatch_reservations
        (organization_id,claim_id,recipient_key,vehicle_id,estimated_cost_cents)
        VALUES (${org},${claim},${key},${candidate.vehicle_id},${settings.estimated_cost_cents})`);
      await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='dispatching',claim_id=${claim},claimed_at=now()
        WHERE organization_id=${org} AND recipient_key=${key} AND vehicle_id=${candidate.vehicle_id}`);
      return { ...candidate, claim_id: claim };
    });
    if (!job) return;

    await db.transaction(async tx => {
      await lockRadar(tx, org);
      const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_radar_outbox
        WHERE organization_id=${org} AND claim_id=${job.claim_id} AND state='dispatching'`);
      if (!rows.length) return;
      const settings = await this.controls(tx, org);
      const { rows: [vehicle] } = await tx.execute<Candidate>(sql`SELECT ${projection} ${source}
        WHERE v.organization_id=${org} AND v.id=${job.vehicle_id} AND ${available}`);
      const { rows: [interest] } = await tx.execute<{ phone:string;criteria:RadarCriteria;allow_similar:boolean }>(sql`
        SELECT i.phone,i.criteria,i.allow_similar FROM platform.vehicle_radar_interests i
        WHERE i.organization_id=${org} AND i.id=${job.interest_id} AND i.recipient_key=${job.recipient_key}
          AND i.state='active' AND i.phone_verified_at IS NOT NULL AND i.opted_out_at IS NULL
          AND (i.expires_at IS NULL OR i.expires_at>now())
          AND NOT EXISTS (SELECT 1 FROM platform.vehicle_radar_suppressions s
            WHERE s.organization_id=i.organization_id AND s.recipient_key=i.recipient_key)`);
      const match = vehicle && interest && matchVehicle(interest.criteria, vehicle, interest.allow_similar);
      const exact = match && match.kind === "EXACT";
      if (!settings || (!job.approved_at && settings.approval_mode === "manual") ||
        !match || !(exact ? settings.exact_enabled : settings.similar_enabled)) {
        const state = !settings ? "queued" : !job.approved_at && settings.approval_mode === "manual" ? "pending_approval" : "suppressed";
        await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state=${state},claim_id=NULL WHERE claim_id=${job.claim_id}`);
        await tx.execute(sql`UPDATE platform.vehicle_radar_dispatch_reservations SET released_at=now() WHERE claim_id=${job.claim_id}`);
        return;
      }
      const priced = vehicle.price === null ? "Consulte o valor" : money.format(vehicle.price / 100);
      const result = await transport.sendTemplate({
        recipient: interest.phone, candidateKey: job.claim_id,
        template: {
          name: exact ? config.exactName : config.similarName,
          locale: exact ? config.exactLocale : config.similarLocale,
          parameters: [[vehicle.brand,vehicle.model,vehicle.version].filter(Boolean).join(" "), String(vehicle.modelYear),
            priced, new URL("/veiculos/"+encodeURIComponent(vehicle.slug)+"/", config.publicOrigin).href],
        },
      });
      const retry = result.outcome === "retryable" && job.attempts < 2;
      const state = result.outcome === "accepted" ? "accepted" : result.outcome === "unknown" ? "ambiguous" : retry ? "queued" : "failed";
      const next = retry ? new Date(Math.max(Date.now()+60000 * 2**job.attempts, result.retryAfter?.getTime() ?? 0)).toISOString() : null;
      await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state=${state},attempts=attempts+1,next_attempt_at=${next},
        provider_message_id=${result.outcome === "accepted" ? result.providerMessageId : null},
        failure_code=${result.outcome === "accepted" ? null : result.outcome},
        claim_id=CASE WHEN ${retry} THEN NULL ELSE claim_id END WHERE claim_id=${job.claim_id}`);
      if (result.outcome === "retryable" || result.outcome === "rejected")
        await tx.execute(sql`UPDATE platform.vehicle_radar_dispatch_reservations SET released_at=now() WHERE claim_id=${job.claim_id}`);
    });
  }

  private async controls(tx: Transaction, org: string) {
    return (await tx.execute<Settings>(sql`SELECT * FROM platform.vehicle_radar_delivery_settings
      WHERE organization_id=${org} AND enabled AND NOT emergency_stop AND estimated_cost_cents>0 AND budget_cents>0`)).rows[0];
  }
}
