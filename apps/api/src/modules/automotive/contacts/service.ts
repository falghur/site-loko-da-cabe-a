import { BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from "@nestjs/common";
import sharp from "sharp";
import {append} from "../commercial/records.js";
import { createHmac, randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { authSecret } from "../../../core/auth/auth.service.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import type { z } from "zod";
import { leadChangeInput, leadListQuery, publicLeadInput, settingsInput } from "./contracts.js";

type Settings = z.infer<typeof settingsInput>;
type PublicLead = z.infer<typeof publicLeadInput>;
type Change = z.infer<typeof leadChangeInput>;

function publicSettings(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  return {
    commercialName: row.commercialName, branding: row.branding, whatsappNumber: row.whatsappNumber, telephone: row.telephone,
    email: row.email, address: row.address, businessHours: row.businessHours,
    instagramProfile: row.instagramProfile, whatsappTemplate: row.whatsappTemplate, interestEnabled: row.interestEnabled,
  };
}
function leadState(row: Record<string, unknown>) { return { status: row.status, revision: row.revision }; }

@Injectable()
export class AutomotiveContacts {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.automotive.db; }

  async settings(org: string) {
    const { rows: [row] } = await this.db.execute(sql`SELECT organization_id AS "organizationId", commercial_name AS "commercialName",
      branding, whatsapp_number AS "whatsappNumber", telephone, email, address, business_hours AS "businessHours",
      instagram_profile AS "instagramProfile", whatsapp_template AS "whatsappTemplate", interest_enabled AS "interestEnabled",
      revision, updated_at AS "updatedAt" FROM platform.commercial_settings WHERE organization_id=${org}`);
    return row ?? null;
  }

  async saveSettings(org: string, actor: string, input: Settings) {
    return this.db.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute(sql`SELECT revision FROM platform.commercial_settings WHERE organization_id=${org} FOR UPDATE`);
      if (Number(current?.revision ?? 0) !== input.revision) throw new ConflictException("As configurações mudaram. Atualize antes de salvar.");
      const revision = input.revision + 1;
      const { rows: [row] } = await tx.execute(sql`INSERT INTO platform.commercial_settings
        (organization_id,commercial_name,branding,whatsapp_number,telephone,email,address,business_hours,instagram_profile,whatsapp_template,interest_enabled,revision,updated_at,updated_by)
        VALUES (${org},${input.commercialName},${JSON.stringify(input.branding ?? {})}::jsonb,${input.whatsappNumber},${input.telephone},${input.email},${input.address},${input.businessHours},${input.instagramProfile},${input.whatsappTemplate},${input.interestEnabled},${revision},now(),${actor})
        ON CONFLICT (organization_id) DO UPDATE SET commercial_name=excluded.commercial_name,whatsapp_number=excluded.whatsapp_number,
          branding=platform.commercial_settings.branding || excluded.branding,
          telephone=excluded.telephone,email=excluded.email,address=excluded.address,business_hours=excluded.business_hours,
          instagram_profile=excluded.instagram_profile,whatsapp_template=excluded.whatsapp_template,interest_enabled=excluded.interest_enabled,
          revision=excluded.revision,updated_at=now(),updated_by=excluded.updated_by
        RETURNING organization_id AS "organizationId",commercial_name AS "commercialName",branding,whatsapp_number AS "whatsappNumber",telephone,email,address,
          business_hours AS "businessHours",instagram_profile AS "instagramProfile",whatsapp_template AS "whatsappTemplate",
          interest_enabled AS "interestEnabled",revision,updated_at AS "updatedAt"`);
      await tx.execute(sql`INSERT INTO platform.automotive_settings_events (organization_id,actor_id,revision) VALUES (${org},${actor},${revision})`);
      return row;
    });
  }

  async publicSettings(org: string) { return publicSettings(await this.settings(org) ?? undefined); }

  async submit(input: PublicLead) {
    if (input.honeypot) return { accepted: true };
    if (!input.privacyAccepted) throw new BadRequestException("Confirme o aviso de privacidade para enviar.");
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM platform.automotive_lead_limits WHERE organization_id=${input.organizationId} AND window_started < now()-interval '1 day'`);
      const { rows: [settings] } = await tx.execute(sql`SELECT interest_enabled AS enabled FROM platform.commercial_settings
        WHERE organization_id=${input.organizationId}`);
      const interestEnabled = settings?.enabled === true || settings?.enabled === "t";
      if (!interestEnabled && !input.upcomingArrivalId) throw new ConflictException("O formulário de interesse não está disponível.");
      let vehicle: Record<string, unknown> | null = null;
      if (input.vehicleSlug) {
        const { rows: [found] } = await tx.execute(sql`SELECT v.id,v.slug,b.name AS brand,m.name AS model,v.version,v.manufacture_year AS "manufactureYear",
            v.model_year AS "modelYear",v.commercial_status AS status
          FROM platform.vehicles v LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
          LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id
          WHERE v.organization_id=${input.organizationId} AND v.slug=${input.vehicleSlug} AND v.publication_status='published' AND v.archived_at IS NULL FOR SHARE OF v`);
        if (!found) throw new NotFoundException("Este veículo não está disponível para consulta.");
        vehicle = found;
      }
      let upcomingArrivalId: string | null = null;
      if (input.upcomingArrivalId) {
        const { rows: [arrival] } = await tx.execute(sql`SELECT id FROM platform.upcoming_arrivals WHERE organization_id=${input.organizationId}
          AND id=${input.upcomingArrivalId} AND published AND NOT archived FOR SHARE`);
        if (!arrival) throw new NotFoundException("Esta chegada não está disponível para consulta.");
        upcomingArrivalId = String(arrival.id);
      }
      const contactHash = createHmac("sha256", authSecret()).update(input.organizationId + ":" + input.phone).digest("hex");
      const { rows: [limit] } = await tx.execute(sql`INSERT INTO platform.automotive_lead_limits
        (organization_id,contact_hash,window_started,attempts) VALUES (${input.organizationId},${contactHash},now(),1)
        ON CONFLICT (organization_id,contact_hash) DO UPDATE SET
          attempts=CASE WHEN platform.automotive_lead_limits.window_started < now()-interval '1 hour' THEN 1 ELSE platform.automotive_lead_limits.attempts+1 END,
          window_started=CASE WHEN platform.automotive_lead_limits.window_started < now()-interval '1 hour' THEN now() ELSE platform.automotive_lead_limits.window_started END
        RETURNING attempts`);
      if (Number(limit.attempts) > 5) throw new HttpException("Muitas solicitações. Tente novamente mais tarde.", HttpStatus.TOO_MANY_REQUESTS);
      const snapshot = vehicle ? { slug: vehicle.slug, brand: vehicle.brand, model: vehicle.model, version: vehicle.version,
        manufactureYear: vehicle.manufactureYear, modelYear: vehicle.modelYear, status: vehicle.status } : null;
      const id = randomUUID();
      const { rows: [created] } = await tx.execute(sql`INSERT INTO platform.automotive_leads
        (organization_id,id,vehicle_id,vehicle_snapshot,upcoming_arrival_id,source,name,phone,email,message,submission_key)
        VALUES (${input.organizationId},${id},${vehicle?.id ?? null},${snapshot ? JSON.stringify(snapshot) : null}::jsonb,${upcomingArrivalId},
          ${upcomingArrivalId ? "upcoming_arrival" : vehicle ? "vehicle" : "general"},
          ${input.name},${input.phone},${input.email},${input.message},${input.submissionKey})
        ON CONFLICT (organization_id,submission_key) DO NOTHING RETURNING id`);
      if (!created) throw new ConflictException("Esta solicitação já foi recebida.");
      if(input.trade){
        if(upcomingArrivalId||snapshot?.status==="sold"||!(await tx.execute(sql`SELECT 1 FROM platform.commercial_current WHERE organization_id=${input.organizationId} AND kind='settings' AND id=${input.organizationId} AND payload->>'trade'='true'`)).rows.length)throw new ConflictException("Troca indisponível.");
        const photos:string[]=[];
        for(const encoded of input.trade.photos){
          try{
            const image=sharp(Buffer.from(encoded,"base64"),{limitInputPixels:16000000,failOn:"warning"});
            const meta=await image.metadata();
            if(!["jpeg","png","webp"].includes(meta.format)||(meta.pages??1)>1)throw Error();
            photos.push((await image.rotate().resize({width:1024,height:1024,fit:"inside",withoutEnlargement:true}).webp({quality:80}).toBuffer()).toString("base64"));
          }catch{throw new BadRequestException("Fotografia inválida.");}
        }
        await append(tx,input.organizationId,"trade",null,{id,revision:0,vehicle:vehicle?String(vehicle.id):null,parent:id,payload:{...input.trade,photos}});
      }
      await tx.execute(sql`INSERT INTO platform.automotive_lead_events (organization_id,lead_id,event_type,new_state)
        VALUES (${input.organizationId},${id},'submitted',${JSON.stringify({ status: "new", revision: 1 })}::jsonb)`);
      return { accepted: true };
    });
  }

  async notifications(org: string, permissions: string[],actor?:string) {
    const sources = [];
    if(actor&&permissions.includes("automotive.leads.read"))sources.push(sql`
      SELECT 'tasks' AS source,count(*)::int AS total,max(greatest(recorded_at,(payload->>'due')::date AT TIME ZONE 'America/Sao_Paulo')) AS latest
      FROM platform.commercial_current WHERE organization_id=${org} AND kind='task' AND payload->>'seller'=${actor}
       AND payload->>'status'='Aberta' AND (payload->>'due')::date<=(now() AT TIME ZONE 'America/Sao_Paulo')::date HAVING count(*)>0`);
    if (permissions.includes("automotive.leads.read")) sources.push(sql`
      SELECT 'leads' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.automotive_leads WHERE organization_id=${org} AND status='new' HAVING count(*) > 0`);
    if (permissions.includes("automotive.visits.read")) sources.push(sql`
      SELECT 'visits' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.visit_appointments WHERE organization_id=${org} AND status='requested' HAVING count(*) > 0`);
    if (permissions.includes("automotive.leads.read")) sources.push(sql`
      SELECT 'radar' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.vehicle_radar_interests WHERE organization_id=${org} AND state='active' AND (expires_at IS NULL OR expires_at>now()) HAVING count(*) > 0`);
    if (!sources.length) return [];
    const { rows } = await this.db.execute(sql`${sql.join(sources, sql` UNION ALL `)} ORDER BY latest DESC`);
    return rows;
  }

  async list(org: string, query: z.infer<typeof leadListQuery>) {
    const parts = [sql`l.organization_id=${org}`];
    if (query.status) parts.push(sql`l.status=${query.status}`);
    if (query.vehicleId) parts.push(sql`(l.vehicle_id=${query.vehicleId} OR l.related_vehicle_id=${query.vehicleId})`);
    if (query.upcomingArrivalId) parts.push(sql`l.upcoming_arrival_id=${query.upcomingArrivalId}`);
    if (query.search) { const pattern = `%${query.search.replace(/[\\%_]/g, "\\$&")}%`; parts.push(sql`(l.name ILIKE ${pattern} OR l.phone ILIKE ${pattern} OR coalesce(l.email,'') ILIKE ${pattern})`); }
    const where = sql.join(parts.map((part) => sql`(${part})`), sql` AND `);
    const { rows: [countRow] } = await this.db.execute(sql`SELECT count(*)::integer AS count FROM platform.automotive_leads l WHERE ${where}`);
    const { rows } = await this.db.execute(sql`SELECT l.id,coalesce(l.vehicle_id,l.related_vehicle_id) AS "vehicleId",l.vehicle_snapshot AS "vehicleSnapshot",l.upcoming_arrival_id AS "upcomingArrivalId",l.source,u.title AS "arrivalTitle",l.name,l.phone,l.email,l.message,l.status,
      l.internal_observations AS "internalObservations",l.revision,l.created_at AS "createdAt",l.updated_at AS "updatedAt"
      FROM platform.automotive_leads l LEFT JOIN platform.upcoming_arrivals u ON u.organization_id=l.organization_id AND u.id=l.upcoming_arrival_id
      WHERE ${where} ORDER BY l.created_at DESC,l.id DESC LIMIT ${query.pageSize+1} OFFSET ${(query.page-1)*query.pageSize}`);
    return { items: rows.slice(0, query.pageSize), page: query.page, pageSize: query.pageSize, hasMore: rows.length > query.pageSize, total: countRow.count };
  }

  async leadVehicles(org: string) {
    const { rows } = await this.db.execute(sql`SELECT DISTINCT ON (coalesce(vehicle_id,related_vehicle_id)) coalesce(vehicle_id,related_vehicle_id) AS id,vehicle_snapshot AS snapshot
      FROM platform.automotive_leads WHERE organization_id=${org} AND coalesce(vehicle_id,related_vehicle_id) IS NOT NULL
      ORDER BY coalesce(vehicle_id,related_vehicle_id),created_at DESC`);
    return rows;
  }

  async detail(org: string, id: string) {
    const { rows: [row] } = await this.db.execute(sql`SELECT l.id,coalesce(l.vehicle_id,l.related_vehicle_id) AS "vehicleId",l.vehicle_snapshot AS "vehicleSnapshot",l.upcoming_arrival_id AS "upcomingArrivalId",l.source,u.title AS "arrivalTitle",l.name,l.phone,l.email,l.message,l.status,
      l.internal_observations AS "internalObservations",l.revision,l.created_at AS "createdAt",l.updated_at AS "updatedAt"
      FROM platform.automotive_leads l LEFT JOIN platform.upcoming_arrivals u ON u.organization_id=l.organization_id AND u.id=l.upcoming_arrival_id
      WHERE l.organization_id=${org} AND l.id=${id}`);
    if (!row) throw new NotFoundException("Interessado não encontrado.");
    const { rows: events } = await this.db.execute(sql`SELECT id,event_type AS event,actor_id AS "actorId",previous_state AS previous,new_state AS current,created_at AS "createdAt"
      FROM platform.automotive_lead_events WHERE organization_id=${org} AND lead_id=${id} ORDER BY created_at,id`);
    return { ...row, events };
  }

  async change(org: string, id: string, actor: string, input: Change) {
    return this.db.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute(sql`SELECT status,revision,internal_observations AS "internalObservations" FROM platform.automotive_leads
        WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
      if (!current) throw new NotFoundException("Interessado não encontrado.");
      if (Number(current.revision) !== input.revision) throw new ConflictException("O registro mudou. Atualize para revisar a versão atual.");
      const { rows: [updated] } = await tx.execute(sql`UPDATE platform.automotive_leads SET status=${input.status},internal_observations=${input.internalObservations},
        revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id}
        RETURNING id,coalesce(vehicle_id,related_vehicle_id) AS "vehicleId",vehicle_snapshot AS "vehicleSnapshot",name,phone,email,message,status,
          internal_observations AS "internalObservations",revision,created_at AS "createdAt",updated_at AS "updatedAt"`);
      const event = current.status === input.status ? "observations_changed" : "status_changed";
      await tx.execute(sql`INSERT INTO platform.automotive_lead_events (organization_id,lead_id,actor_id,event_type,previous_state,new_state)
        VALUES (${org},${id},${actor},${event},${JSON.stringify(leadState(current))}::jsonb,${JSON.stringify(leadState(updated))}::jsonb)`);
      return updated;
    });
  }
}
