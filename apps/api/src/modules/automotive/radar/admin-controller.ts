import { suppressRadarRecipient } from "./suppression.js";
import { metaWhatsAppConfig } from "./meta-whatsapp.js";
import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Put, Query, Req } from "@nestjs/common";
import { sql } from "@platform/database";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import { InventoryAccess } from "../inventory/access.js";
import { parse, uuid } from "../inventory/contracts.js";
import { lockRadar } from "./persistence.js";

const states = z.enum(["pending_verification", "active", "paused", "fulfilled", "expired", "cancelled"]);

@Controller("admin/automotive/:org/radar")
export class AdminVehicleRadarController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(InventoryAccess) private readonly access: InventoryAccess) {}

  private get db() { return this.database.connections.automotive.db; }

  @Get()
  @Header("Cache-Control", "no-store, private")
  async list(@Req() req: AuthRequest, @Param("org") raw: string,
    @Query("search") rawSearch?: string, @Query("state") rawState?: string, @Query("page") rawPage?: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "automotive.leads.read");
    const search = parse(z.string().trim().max(120), rawSearch ?? "");
    const state = parse(states.or(z.literal("")), rawState ?? "");
    const page = parse(z.coerce.number().int().min(1).max(10000), rawPage ?? "1");
    const effectiveState = sql`CASE WHEN i.state IN ('active','pending_verification','paused') AND i.expires_at<=now()
      THEN 'expired' ELSE i.state END`;
    const [summary, demand, interests, outbox] = await Promise.all([
      this.db.execute(sql`
        SELECT count(*) FILTER (WHERE ${effectiveState}='active' AND i.phone_verified_at IS NOT NULL)::int AS active,
          count(*) FILTER (WHERE ${effectiveState}='pending_verification')::int AS pending,
          count(DISTINCT i.recipient_key) FILTER (WHERE ${effectiveState} IN ('active','pending_verification','paused'))::int AS contacts,
          (SELECT count(*)::int FROM platform.vehicle_radar_matches WHERE organization_id=${org} AND current_match AND kind='EXACT') AS exact,
          (SELECT count(*)::int FROM platform.vehicle_radar_matches WHERE organization_id=${org} AND current_match AND kind='SIMILAR') AS similar
        FROM platform.vehicle_radar_interests i WHERE organization_id=${org}`),
      this.db.execute(sql`
        SELECT group_name AS "group", label, count FROM (
          SELECT group_name,label,count(*)::int AS count,
            row_number() OVER (PARTITION BY group_name ORDER BY count(*) DESC,label) AS rank
          FROM platform.vehicle_radar_interests i CROSS JOIN LATERAL (VALUES
            ('Marca', i.criteria->>'brand'), ('Modelo', i.criteria->>'model'),
            ('Preço', CASE WHEN i.criteria ? 'minPrice' OR i.criteria ? 'maxPrice'
              THEN coalesce(i.criteria->>'minPrice','') || ':' || coalesce(i.criteria->>'maxPrice','') END)
          ) AS entries(group_name,label)
          WHERE i.organization_id=${org} AND ${effectiveState} IN ('active','pending_verification','paused') AND label IS NOT NULL
          GROUP BY group_name,label
        ) ranked WHERE rank<=5 ORDER BY group_name,rank`),
      this.db.execute(sql`
        SELECT i.id,i.customer_name AS name,i.phone,i.criteria,i.preferences,i.allow_similar AS "allowSimilar",
          i.consent_version AS "consentVersion",i.consent_source AS "consentSource",i.consented_at AS "consentedAt",
          i.phone_verified_at AS "verifiedAt",i.created_at AS "createdAt",i.expires_at AS "expiresAt",
          ${effectiveState} AS state,
          (${effectiveState}='active' AND i.phone_verified_at IS NOT NULL AND i.opted_out_at IS NULL) AS "canContact",
          coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.vehicle_id,'kind',m.kind,'reasons',m.reasons,'stockCode',v.stock_code)
            ORDER BY m.kind,m.created_at DESC) FROM platform.vehicle_radar_matches m
            JOIN platform.vehicles v ON v.organization_id=m.organization_id AND v.id=m.vehicle_id
            WHERE m.organization_id=i.organization_id AND m.interest_id=i.id AND m.current_match), '[]'::jsonb) AS matches
        FROM platform.vehicle_radar_interests i WHERE i.organization_id=${org}
          AND (${state}='' OR ${effectiveState}=${state})
          AND (${search}='' OR strpos(lower(concat_ws(' ',i.customer_name,i.phone,i.criteria->>'brand',i.criteria->>'model')),lower(${search}))>0)
        ORDER BY i.created_at DESC,i.id LIMIT 21 OFFSET ${(page-1)*20}`),
      this.db.execute(sql`SELECT o.interest_id AS "interestId",o.vehicle_id AS "vehicleId",o.created_at AS "createdAt",
        o.state,o.failure_code AS "failureCode"
        FROM platform.vehicle_radar_outbox o JOIN platform.vehicle_radar_interests i
          ON i.organization_id=o.organization_id AND i.id=o.interest_id
        WHERE o.organization_id=${org} ORDER BY o.created_at DESC,o.vehicle_id,o.interest_id LIMIT 50`),
    ]);
    return { summary: summary.rows[0], demand: demand.rows, items: interests.rows.slice(0,20), hasNext: interests.rows.length>20, outbox: outbox.rows };
  }

  @Get("whatsapp")
  @Header("Cache-Control", "no-store, private")
  async whatsapp(@Req() req: AuthRequest, @Param("org") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "automotive.leads.read");
    const [settings, counts, usage] = await Promise.all([
      this.db.execute(sql`SELECT enabled,emergency_stop,approval_mode,exact_enabled,similar_enabled,daily_limit,
        monthly_limit,budget_cents,estimated_cost_cents,cooldown_hours,interest_days
        FROM platform.vehicle_radar_delivery_settings WHERE organization_id=${org}`),
      this.db.execute(sql`SELECT state,count(*)::int AS count FROM platform.vehicle_radar_outbox
        WHERE organization_id=${org} GROUP BY state`),
      this.db.execute(sql`SELECT count(*) FILTER (WHERE reserved_at >=
          (date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))::int AS daily,
        count(*)::int AS monthly,coalesce(sum(estimated_cost_cents),0)::text AS estimated
        FROM platform.vehicle_radar_dispatch_reservations WHERE organization_id=${org} AND released_at IS NULL
          AND reserved_at >= (date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')`),
    ]);
    return { configured: metaWhatsAppConfig()?.organization === org,
      runtimeEnabled: process.env.RADAR_META_LIVE_DELIVERY === "true",
      settings: settings.rows[0] ?? null, counts: counts.rows, usage: usage.rows[0] };
  }

  @Put("whatsapp/settings")
  async saveWhatsApp(@Req() req: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "automotive.settings.manage", true);
    const input = parse(z.strictObject({
      enabled: z.boolean(), emergency_stop: z.boolean(), approval_mode: z.enum(["manual","automatic"]),
      exact_enabled: z.boolean(), similar_enabled: z.boolean(),
      daily_limit: z.number().int().min(1).max(10000), monthly_limit: z.number().int().min(1).max(300000),
      budget_cents: z.number().int().min(0).max(2147483647), estimated_cost_cents: z.number().int().min(0).max(2147483647),
      cooldown_hours: z.number().int().min(1).max(8760), interest_days: z.number().int().min(1).max(365),
    }).refine(value => !value.enabled || (value.estimated_cost_cents > 0 && value.budget_cents >= value.estimated_cost_cents)),
    body);
    await this.db.transaction(async tx => {
      await lockRadar(tx, org);
      await tx.execute(sql`INSERT INTO platform.vehicle_radar_delivery_settings
        (organization_id,enabled,emergency_stop,approval_mode,exact_enabled,similar_enabled,daily_limit,monthly_limit,
          budget_cents,estimated_cost_cents,cooldown_hours,interest_days,updated_by)
        VALUES (${org},${input.enabled},${input.emergency_stop},${input.approval_mode},${input.exact_enabled},${input.similar_enabled},
          ${input.daily_limit},${input.monthly_limit},${input.budget_cents},${input.estimated_cost_cents},
          ${input.cooldown_hours},${input.interest_days},${actor})
        ON CONFLICT (organization_id) DO UPDATE SET enabled=excluded.enabled,emergency_stop=excluded.emergency_stop,
          approval_mode=excluded.approval_mode,exact_enabled=excluded.exact_enabled,similar_enabled=excluded.similar_enabled,
          daily_limit=excluded.daily_limit,monthly_limit=excluded.monthly_limit,budget_cents=excluded.budget_cents,
          estimated_cost_cents=excluded.estimated_cost_cents,cooldown_hours=excluded.cooldown_hours,interest_days=excluded.interest_days,
          updated_at=now(),updated_by=excluded.updated_by`);
    });
    return { saved: true };
  }

  @Put("whatsapp/approve")
  async approve(@Req() req: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "automotive.leads.manage", true);
    const { interestId, vehicleId } = parse(z.strictObject({ interestId: uuid, vehicleId: uuid }), body);
    await this.db.transaction(async tx => {
      await lockRadar(tx, org);
      const { rows } = await tx.execute(sql`UPDATE platform.vehicle_radar_outbox
        SET state='queued',approved_at=now(),approved_by=${actor}
        WHERE organization_id=${org} AND interest_id=${interestId} AND vehicle_id=${vehicleId}
          AND state='pending_approval' RETURNING vehicle_id`);
      if (!rows.length) throw new NotFoundException("Notificação indisponível para aprovação.");
    });
    return { approved: true };
  }

  @Put(":interest")
  @Header("Cache-Control", "no-store, private")
  async update(@Req() req: AuthRequest, @Param("org") raw: string, @Param("interest") rawInterest: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "automotive.leads.manage", true);
    const interest = parse(uuid, rawInterest);
    const { state } = parse(z.strictObject({ state: z.enum(["paused","fulfilled","cancelled","expired","opt_out"]) }), body);
    return this.db.transaction(async tx => {
      await lockRadar(tx, org);
      if (state === "opt_out") {
        const { rows: [contact] } = await tx.execute<{ recipient_key: string }>(sql`
          SELECT recipient_key FROM platform.vehicle_radar_interests
          WHERE organization_id=${org} AND id=${interest} AND recipient_key IS NOT NULL`);
        if (!contact) throw new NotFoundException("Contato indisponível para esta ação.");
        await suppressRadarRecipient(tx, org, contact.recipient_key);
        return { state: "cancelled" };
      }
      const { rows } = await tx.execute(sql`UPDATE platform.vehicle_radar_interests
        SET state=${state},updated_at=now(),opted_out_at=CASE WHEN ${state}='cancelled' THEN now() ELSE opted_out_at END
        WHERE organization_id=${org} AND id=${interest} AND state IN ('active','pending_verification','paused') RETURNING id`);
      if (!rows.length) throw new NotFoundException("Interesse indisponível para esta ação.");
      await tx.execute(sql`UPDATE platform.vehicle_radar_matches SET current_match=false
        WHERE organization_id=${org} AND interest_id=${interest}`);
      await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='cancelled'
        WHERE organization_id=${org} AND interest_id=${interest}
          AND state IN ('held_integration_disabled','pending_approval','queued')`);
      return { state };
    });
  }
}
