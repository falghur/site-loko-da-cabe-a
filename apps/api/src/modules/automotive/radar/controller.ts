import { metaWhatsAppConfig } from "./meta-whatsapp.js";
import { BadRequestException, Body, Controller, Header, HttpException, Inject, NotFoundException, Post, Req } from "@nestjs/common";
import { createHmac, randomBytes } from "node:crypto";
import { sql } from "@platform/database";
import { z } from "zod";
import { boundary, requestHeader, type AuthRequest } from "../../../core/auth/auth-request.js";
import { authSecret } from "../../../core/auth/auth.service.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import { InventoryAccess } from "../inventory/access.js";
import { category, parse, uuid, vehicleFields } from "../inventory/contracts.js";
import { findInitialMatches, lockRadar } from "./persistence.js";

const optionalText = (max: number) => z.string().trim().min(1).max(max).optional();
const criteria = z.strictObject({
  category,
  reducedSlug:z.string().max(120).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).optional(),
  brand: optionalText(100),
  model: optionalText(100),
  version: optionalText(100),
  minYear: vehicleFields.shape.modelYear.unwrap().unwrap().optional(),
  maxYear: vehicleFields.shape.modelYear.unwrap().unwrap().optional(),
  minPrice: vehicleFields.shape.price.unwrap().unwrap().optional(),
  maxPrice: vehicleFields.shape.price.unwrap().unwrap().optional(),
  maxMileage: vehicleFields.shape.mileage.unwrap().unwrap().optional(),
  fuel: vehicleFields.shape.fuel.unwrap().unwrap().optional(),
  transmission: vehicleFields.shape.transmission.unwrap().unwrap().optional(),
  bodyType: optionalText(50),
}).refine(value => Object.keys(value).some(key => key !== "category" && value[key as keyof typeof value] !== undefined),
  "Informe pelo menos um critério além do tipo de veículo.")
  .refine(value => (value.minYear ?? 0) <= (value.maxYear ?? Infinity), "O ano máximo deve ser igual ou maior que o mínimo.")
  .refine(value => (value.minPrice ?? 0) <= (value.maxPrice ?? Infinity), "O preço máximo deve ser igual ou maior que o mínimo.");

const phone = z.string().trim().max(32).regex(/^\+?[\d\s().-]+$/).transform(value => {
  const digits = value.replace(/\D/g, "");
  return digits.length > 11 ? "+" + digits : "+55" + digits;
}).pipe(z.string().regex(/^\+55[1-9][0-9]{9,10}$/, "Informe um número brasileiro com DDD."));

const registration = z.strictObject({
  organizationId: uuid,
  name: z.string().trim().min(1).max(120),
  phone,
  criteria,
  preferences: optionalText(500),
  allowSimilar: z.boolean(),
  consent: z.literal(true),
});

export function radarHash(purpose: string, org: string, value: string) {
  return createHmac("sha256", authSecret()).update(JSON.stringify([purpose, org, value])).digest("hex");
}

@Controller("public/automotive/radar")
export class PublicVehicleRadarController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(InventoryAccess) private readonly access: InventoryAccess) {}

  @Post()
  @Header("Cache-Control", "no-store")
  async register(@Req() request: AuthRequest, @Body() body: unknown) {
    boundary(request, true);
    const input = parse(registration, body);
    const org = input.organizationId;
    if (!(await this.access.publicOrganization(org))) throw new NotFoundException("Radar indisponível.");
    const db = this.database.connections.automotive.db;
    const address = requestHeader(request, "x-auth-address") ?? "unknown";
    const limits = [
      { key: radarHash("radar-address-limit", org, address), max: 30 },
      { key: radarHash("radar-phone-limit", org, input.phone), max: 6 },
    ];
    const limited = await db.transaction(async tx => {
      let exceeded = false;
      for (const { key, max } of limits) {
        const { rows: [row] } = await tx.execute<{ attempts: number }>(sql`
          INSERT INTO platform.vehicle_radar_limits AS l (organization_id,key_hash,window_started_at,attempts)
          VALUES (${org},${key},now(),1)
          ON CONFLICT (organization_id,key_hash) DO UPDATE SET
            attempts=CASE WHEN l.window_started_at <= now()-interval '1 hour' THEN 1 ELSE least(l.attempts+1, 31) END,
            window_started_at=CASE WHEN l.window_started_at <= now()-interval '1 hour' THEN now() ELSE l.window_started_at END
          RETURNING attempts`);
        if (row.attempts > max) exceeded = true;
      }
      return exceeded;
    });
    if (limited) throw new HttpException("Limite de cadastros atingido. Tente mais tarde.", 429);
    const token = randomBytes(32).toString("base64url");
    return db.transaction(async tx => {
      await lockRadar(tx, org);
      const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_categories WHERE key=${input.criteria.category}`);
      if (!rows.length) throw new BadRequestException("Tipo de veículo inválido.");
      const { rows: [interest] } = await tx.execute<{ id: string }>(sql`
        INSERT INTO platform.vehicle_radar_interests
          (organization_id,customer_name,phone,recipient_key,ownership_hash,criteria,preferences,allow_similar,consent_version,consent_source,expires_at)
        VALUES (${org},${input.name},${input.phone},${radarHash("radar-recipient", org, input.phone)},
          ${radarHash("radar-ownership", org, token)},${JSON.stringify(input.criteria)}::jsonb,
          ${input.preferences ?? null},${input.allowSimilar},'whatsapp-radar-v1','public-radar',now()+coalesce((SELECT interest_days FROM platform.vehicle_radar_delivery_settings WHERE organization_id=${org}),90)*interval '1 day')
        RETURNING id`);
      const config = metaWhatsAppConfig();
      const verificationAvailable = config?.organization === org;
      let verificationUrl: string | undefined;
      if (verificationAvailable) {
        const challenge = randomBytes(24).toString("base64url");
        await tx.execute(sql`INSERT INTO platform.vehicle_radar_phone_challenges
          (organization_id,interest_id,challenge_hash,expires_at)
          VALUES (${org},${interest.id},${radarHash("radar-challenge", org, challenge)},now()+interval '30 minutes')`);
        verificationUrl = "https://wa.me/" + config.businessPhone.slice(1) + "?text=" +
          encodeURIComponent("CONFIRMAR RADAR " + challenge);
      }
      return { state: "pending_verification", verificationAvailable, token, verificationUrl,
        matches: await findInitialMatches(tx, org, interest.id, input.criteria, input.allowSimilar) };
    });
  }
  @Post("manage")
  @Header("Cache-Control","private, no-store")
  async manage(@Req() request:AuthRequest,@Body() body:unknown){
    boundary(request,true);
    const input=parse(z.strictObject({organizationId:uuid,token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),action:z.enum(["read","edit","pause","resume"]),
     criteria:criteria.optional(),preferences:optionalText(500),allowSimilar:z.boolean().optional(),version:z.string().max(60).optional()}),body);
    const org=input.organizationId;
    if(!await this.access.publicOrganization(org))throw new NotFoundException();
    const db = this.database.connections.automotive.db;
    const address = requestHeader(request, "x-auth-address") ?? "unknown";
    const limits = [
      { key: radarHash("radar-management-limit", org, address), max: 30 },

    ];
    const limited = await db.transaction(async tx => {
      let exceeded = false;
      for (const { key, max } of limits) {
        const { rows: [row] } = await tx.execute<{ attempts: number }>(sql`
          INSERT INTO platform.vehicle_radar_limits AS l (organization_id,key_hash,window_started_at,attempts)
          VALUES (${org},${key},now(),1)
          ON CONFLICT (organization_id,key_hash) DO UPDATE SET
            attempts=CASE WHEN l.window_started_at <= now()-interval '1 hour' THEN 1 ELSE least(l.attempts+1, 31) END,
            window_started_at=CASE WHEN l.window_started_at <= now()-interval '1 hour' THEN now() ELSE l.window_started_at END
          RETURNING attempts`);
        if (row.attempts > max) exceeded = true;
      }
      return exceeded;
    });
    if (limited) throw new HttpException("Limite de consultas atingido. Tente mais tarde.", 429);

    return db.transaction(async tx=>{
      await lockRadar(tx,org);
      const {rows:[item]}=await tx.execute<{id:string;state:string;criteria:z.infer<typeof criteria>;preferences:string|null;allow_similar:boolean;version:string;verified:boolean}>(sql`
      SELECT id,state,criteria,preferences,allow_similar,updated_at::text AS version,phone_verified_at IS NOT NULL AS verified FROM platform.vehicle_radar_interests i
      WHERE organization_id=${org} AND ownership_hash=${radarHash("radar-ownership",org,input.token)}
      AND state IN ('active','paused','pending_verification') AND opted_out_at IS NULL AND (expires_at IS NULL OR expires_at>now())
      AND NOT EXISTS(SELECT 1 FROM platform.vehicle_radar_suppressions s WHERE s.organization_id=i.organization_id AND s.recipient_key=i.recipient_key) FOR UPDATE`);
      if(!item)throw new NotFoundException("Interesse indisponível.");
      if(input.action!=="read"){
        if(input.version!==item.version)throw new HttpException("Atualize a busca para revisar a última alteração.",409);
        if(input.action==="edit"){
          if(!input.criteria||input.allowSimilar===undefined||!(await tx.execute(sql`SELECT 1 FROM platform.vehicle_categories WHERE key=${input.criteria.category}`)).rows.length)throw new BadRequestException();
          item.criteria=input.criteria;item.allow_similar=input.allowSimilar;item.preferences=input.preferences??null;
        }else if(input.action==="pause"&&item.state==="active")item.state="paused";
        else if(input.action==="resume"&&item.state==="paused"&&item.verified)item.state="active";
        else throw new BadRequestException("Verifique o telefone antes de alterar a ativação.");
        const {rows:[saved]}=await tx.execute(sql`UPDATE platform.vehicle_radar_interests SET state=${item.state},criteria=${JSON.stringify(item.criteria)}::jsonb,
        allow_similar=${item.allow_similar},preferences=${item.preferences},updated_at=clock_timestamp() WHERE organization_id=${org} AND id=${item.id} RETURNING updated_at::text AS version`);
        item.version=String(saved.version);
        await tx.execute(sql`UPDATE platform.vehicle_radar_matches SET current_match=false WHERE organization_id=${org} AND interest_id=${item.id}`);
        await tx.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='cancelled' WHERE organization_id=${org} AND interest_id=${item.id} AND state IN ('held_integration_disabled','pending_approval','queued')`);
      }
      return {state:item.state,criteria:item.criteria,preferences:item.preferences,allowSimilar:item.allow_similar,version:item.version,
        matches:item.state==="paused"?[]:await findInitialMatches(tx,org,item.id,item.criteria,item.allow_similar)};
    });
  }

  @Post("cancel")
  @Header("Cache-Control", "no-store")
  async cancel(@Req() request: AuthRequest, @Body() body: unknown) {
    boundary(request, true);
    const { organizationId: org, token } = parse(z.strictObject({
      organizationId: uuid, token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    }), body);
    return this.database.connections.automotive.db.transaction(async tx => {
      await lockRadar(tx, org);
      const { rows: [interest] } = await tx.execute<{ id: string; recipient_key: string }>(sql`
        SELECT id,recipient_key FROM platform.vehicle_radar_interests
        WHERE organization_id=${org} AND ownership_hash=${radarHash("radar-ownership", org, token)} FOR UPDATE`);
      if (!interest) throw new NotFoundException("Link inválido ou já utilizado.");
      await tx.execute(sql`UPDATE platform.vehicle_radar_interests SET state='cancelled', opted_out_at=now(),
        customer_name=NULL,phone=NULL,recipient_key=NULL,ownership_hash=NULL,preferences=NULL,updated_at=now(),
        criteria=jsonb_build_object('category', criteria->>'category')
        WHERE organization_id=${org} AND id=${interest.id}`);
      await tx.execute(sql`UPDATE platform.vehicle_radar_matches SET current_match=false,reasons='{}'
        WHERE organization_id=${org} AND interest_id=${interest.id}`);
      await tx.execute(sql`UPDATE platform.vehicle_radar_outbox o SET state='cancelled'
        WHERE o.organization_id=${org} AND o.interest_id=${interest.id}
          AND o.state IN ('held_integration_disabled','pending_approval','queued')`);
      return { state: "cancelled" };
    });
  }

}
