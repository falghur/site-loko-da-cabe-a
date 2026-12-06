import { suppressRadarRecipient } from "./suppression.js";
import { Controller, ForbiddenException, Get, HttpCode, Inject, Post, Query, Req } from "@nestjs/common";
import { safeEqual } from "@platform/auth-security/security";
import { sql } from "@platform/database";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import { InventoryAccess } from "../inventory/access.js";
import { radarHash } from "./controller.js";
import { metaWhatsAppConfig, validMetaSignature } from "./meta-whatsapp.js";
import { lockRadar } from "./persistence.js";

const id = z.string().min(1).max(512);
const inbound = z.object({
  id, from: z.string().regex(/^55[1-9]\d{9,10}$/),
  text: z.object({ body: z.string().max(4096) }).optional(),
  button: z.object({ payload: z.string().max(128) }).optional(),
  interactive: z.object({ button_reply: z.object({ id }).optional() }).optional(),
});
const status = z.object({
  id, status: z.enum(["sent", "delivered", "read", "failed"]),
  timestamp: z.coerce.number().int().positive().max(4102444800),
  biz_opaque_callback_data: z.uuid().optional(),
});
const envelope = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({
    id,
    changes: z.array(z.object({ field: z.string(), value: z.object({
      metadata: z.object({ phone_number_id: id }),
      messages: z.array(z.unknown()).optional(),
      statuses: z.array(z.unknown()).optional(),
    }) })),
  })),
});

@Controller("webhooks/automotive/radar/whatsapp")
export class RadarMetaWebhook {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(InventoryAccess) private readonly access: InventoryAccess) {}

  @Get()
  handshake(@Query("hub.mode") mode: string, @Query("hub.verify_token") token: string, @Query("hub.challenge") challenge: string) {
    const config = metaWhatsAppConfig();
    if (!config || mode !== "subscribe" || typeof token !== "string" || token.length > 200 ||
      !safeEqual(token, config.verificationToken) || typeof challenge !== "string" || !/^\d{1,64}$/.test(challenge))
      throw new ForbiddenException();
    return challenge;
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() request: AuthRequest & { rawBody?: Buffer }) {
    const config = metaWhatsAppConfig();
    const raw = request.rawBody;
    if (!config || !raw || !validMetaSignature(raw, request.headers["x-hub-signature-256"], config.appSecret))
      throw new ForbiddenException();
    const parsed = envelope.safeParse(JSON.parse(raw.toString("utf8")));
    if (!parsed.success || parsed.data.entry.some(entry => entry.id !== config.businessAccountId ||
      entry.changes.some(change => change.value.metadata.phone_number_id !== config.phoneNumberId)) ||
      !await this.access.publicOrganization(config.organization)) throw new ForbiddenException();
    const org = config.organization;
    await this.database.connections.automotive.db.transaction(async tx => {
      await lockRadar(tx, org);
      for (const entry of parsed.data.entry) for (const change of entry.changes) {
        if (change.field !== "messages") continue;
        for (const value of change.value.messages ?? []) {
          const result = inbound.safeParse(value);
          if (!result.success) continue;
          const message = result.data;
          const text = message.text?.body.trim();
          const stop = /^(SAIR|CANCELAR|PARAR)$/i.test(text ?? "") ||
            (message.button?.payload ?? message.interactive?.button_reply?.id) === "RADAR_STOP";
          const challenge = /^CONFIRMAR RADAR ([A-Za-z0-9_-]{32})$/.exec(text ?? "")?.[1];
          if (!stop && !challenge) continue;
          const { rows } = await tx.execute(sql`INSERT INTO platform.vehicle_radar_inbound_receipts (organization_id,event_hash)
            VALUES (${org},${radarHash("radar-event", org, message.id)}) ON CONFLICT DO NOTHING RETURNING event_hash`);
          if (!rows.length) continue;
          const key = radarHash("radar-recipient", org, "+" + message.from);
          if (stop) {
            await suppressRadarRecipient(tx, org, key);
          } else {
            const { rows: [verified] } = await tx.execute<{ interest_id: string }>(sql`
              UPDATE platform.vehicle_radar_phone_challenges c SET consumed_at=now()
              FROM platform.vehicle_radar_interests i
              WHERE c.organization_id=${org} AND c.challenge_hash=${radarHash("radar-challenge", org, challenge!)}
                AND c.consumed_at IS NULL AND c.expires_at>now()
                AND i.organization_id=c.organization_id AND i.id=c.interest_id AND i.recipient_key=${key}
                AND i.state='pending_verification' AND i.opted_out_at IS NULL
                AND (i.expires_at IS NULL OR i.expires_at>now())
                AND NOT EXISTS (SELECT 1 FROM platform.vehicle_radar_suppressions s WHERE s.organization_id=${org}
                  AND s.recipient_key=${key} AND s.suppressed_at>=i.consented_at)
              RETURNING c.interest_id`);
            if (!verified) continue;
            await tx.execute(sql`UPDATE platform.vehicle_radar_interests SET state='active',phone_verified_at=now(),updated_at=now()
              WHERE organization_id=${org} AND id=${verified.interest_id}`);
            await tx.execute(sql`DELETE FROM platform.vehicle_radar_suppressions s USING platform.vehicle_radar_interests i
              WHERE s.organization_id=${org} AND s.recipient_key=${key} AND i.organization_id=s.organization_id
                AND i.id=${verified.interest_id} AND s.suppressed_at<i.consented_at`);
          }
        }
        for (const value of change.value.statuses ?? []) {
          const result = status.safeParse(value);
          if (!result.success) continue;
          const event = result.data;
          const timestamp = new Date(event.timestamp * 1000).toISOString();
          const rank = ["failed","sent","delivered","read"].indexOf(event.status) + 1;
          await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET
            state=${event.status},delivery_status=${event.status},provider_message_id=${event.id},provider_status_at=${timestamp}
            WHERE organization_id=${org}
              AND (provider_message_id=${event.id} OR (provider_message_id IS NULL AND claim_id=${event.biz_opaque_callback_data ?? null}))
              AND state IN ('dispatching','accepted','ambiguous','sent','delivered','read','failed')
              AND CASE state WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'sent' THEN 2 WHEN 'failed' THEN 1 ELSE 0 END < ${rank}`);
        }
      }
    });
    return { received: true };
  }
}
