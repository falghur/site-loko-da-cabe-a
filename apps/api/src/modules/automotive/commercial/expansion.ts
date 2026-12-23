import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { VideoLibrary } from "../../../core/video/video.service.js";
import {showroomJoin,visitReady,publicRoom,type Tx} from "./records.js";
import {lockRadar} from "../radar/persistence.js";
import { Vehicles } from "../inventory/vehicles.js";
import { UpcomingArrivalMedia } from "./arrival-media.js";

const uuid = z.uuid();
const date = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
function timestampIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const timestamp = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(timestamp.getTime())) throw new Error("PostgreSQL returned an invalid appointment timestamp.");
  return timestamp.toISOString();
}
const visitPhone = z.string().trim().min(8).max(32).transform(value => {
  const digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+") && /^\+[1-9]\d{7,14}$/.test(value.replace(/[\s().-]/g, ""))) return value.replace(/[\s().-]/g, "");
  if (/^\d{10,11}$/.test(digits)) return `+55${digits}`;
  if (/^55\d{10,11}$/.test(digits)) return `+${digits}`;
  return value;
}).refine(value => /^\+[1-9]\d{7,14}$/.test(value), "Informe DDD e número, por exemplo (42) 99999-9999.");
export const arrivalInput = z.strictObject({ revision: z.number().int().positive().optional(), title: z.string().trim().min(1).max(160),
  category: z.string().regex(/^[a-z][a-z_]{1,31}$/).nullable().optional(), brandId: uuid.nullable().optional(), modelId: uuid.nullable().optional(),
  modelYear: z.number().int().min(1886).max(2200).nullable().optional(), mileage: z.number().int().nonnegative().nullable().optional(),
  description: z.string().trim().max(5000).nullable().optional(), expectedOn: date.nullable().optional(), priceCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  featured: z.boolean().optional(), published: z.boolean().optional(), archived: z.boolean().optional(), displayOrder: z.number().int().min(0).max(10000).optional(), videoIds: z.array(uuid).max(10).optional() });
export const visitSettingsInput = z.strictObject({ revision: z.number().int().nonnegative(), enabled: z.boolean(), weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  openingTime: time, closingTime: time, durationMinutes: z.number().int().min(15).max(240), noticeHours: z.number().int().min(0).max(720),
  advanceDays: z.number().int().min(1).max(365), capacity: z.number().int().min(1).max(50), blockedDates: z.array(date).max(100) })
  .refine(x => x.openingTime < x.closingTime, { path: ["closingTime"], message: "O fechamento deve ser depois da abertura." })
  .refine(x => new Set(x.weekdays).size === x.weekdays.length, { path: ["weekdays"], message: "Não repita dias da semana." });
const visitFields = { name: z.string().trim().min(1).max(120), phone: visitPhone, email: z.string().trim().email().max(254).transform(v => v.toLowerCase()).nullable(),
  purpose: z.enum(["store", "vehicle", "negotiation", "trade_in", "other"]), vehicleId: uuid.nullable(), upcomingArrivalId: uuid.nullable(),
  desiredAt: z.iso.datetime({ offset: true }), observations: z.string().trim().max(2000).nullable() };
export const publicVisitInput = z.strictObject({ submissionKey: uuid, ...visitFields,
  additional:z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120)).max(9).optional(),
  vehicleSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120).nullable().optional().default(null),
  privacyAccepted: z.literal(true), honeypot: z.string().max(200).optional().default("") })
  .refine(v => !(v.vehicleId && v.upcomingArrivalId), { message: "Escolha um único veículo ou chegada." })
  .refine(v => !(v.vehicleSlug && v.upcomingArrivalId), { message: "Escolha um único veículo ou chegada." });
export const appointmentQuery = z.strictObject({ from: z.iso.datetime({ offset: true }).optional(), to: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(["requested", "confirmed", "rescheduled", "completed", "cancelled", "no_show"]).optional() });
export const appointmentChange = z.strictObject({ revision: z.number().int().positive(), status: z.enum(["confirmed", "rescheduled", "completed", "cancelled", "no_show"]).optional(),
  confirmedAt: z.iso.datetime({ offset: true }).nullable().optional(), internalNotes: z.string().trim().max(4000).nullable().optional() });
export const manualVisitInput = z.strictObject({ ...visitFields, vehicleId: uuid.nullable().optional(), upcomingArrivalId: uuid.nullable().optional(),
  leadId: uuid.nullable().optional() })
  .refine(v => !(v.vehicleId && v.upcomingArrivalId), { message: "Escolha um único veículo ou chegada." });
export const promotionInput = z.strictObject({ revision: z.number().int().nonnegative(), enabled: z.boolean(), eyebrow: z.string().trim().min(1).max(80),
  heading: z.string().trim().min(1).max(160), description: z.string().trim().max(1000).nullable(), destinationUrl: z.string().url().max(500),
  ctaLabel: z.string().trim().min(1).max(80), videoId: uuid.nullable() });

type DB = DatabaseService["connections"]["automotive"]["db"];
type ArrivalInput = z.infer<typeof arrivalInput>;
type VisitSettings = z.infer<typeof visitSettingsInput>;
type VisitInput = z.infer<typeof publicVisitInput>;
type AppointmentChange = z.infer<typeof appointmentChange>;
type Promotion = z.infer<typeof promotionInput>;

@Injectable()
export class AutomotiveExpansion {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(Vehicles) private readonly vehicles: Vehicles, @Inject(VideoLibrary) private readonly videos: VideoLibrary,
    @Inject(UpcomingArrivalMedia) private readonly arrivalMedia: UpcomingArrivalMedia) {}
  private get db(): DB { return this.database.connections.automotive.db; }

  async arrivals(org: string, publicOnly = false) {
    const { rows } = await this.db.execute<Record<string, unknown> & { id: string; priceCents: string | number | null }>(sql`SELECT a.id,a.title,a.category_id AS category,a.brand_id AS "brandId",b.name AS brand,
      a.model_id AS "modelId",m.name AS model,a.model_year AS "modelYear",a.mileage,a.description,a.expected_on AS "expectedOn",
      (a.estimated_price*100)::bigint AS "priceCents",a.featured,a.published,a.archived,a.display_order AS "displayOrder",
      a.converted_vehicle_id AS "convertedVehicleId",a.revision,
      coalesce((SELECT jsonb_agg(jsonb_build_object('id',vm.id,'sourceType',vm.source_type,'title',vm.title,'externalUrl',vm.external_url,
        'posterAlt',vm.poster_alt,'posterUrl',CASE WHEN vm.poster_key IS NOT NULL THEN '/public/automotive/'||a.organization_id||'/videos/'||vm.id||'/poster' ELSE NULL END)
        || jsonb_build_object('playbackUrl',CASE WHEN vm.source_type='upload' THEN '/public/automotive/'||a.organization_id||'/videos/'||vm.id||'/playback' ELSE NULL END)
        ORDER BY av.display_order) FROM platform.upcoming_arrival_videos av JOIN platform.video_media vm
        ON vm.organization_id=av.organization_id AND vm.id=av.video_id WHERE av.organization_id=a.organization_id AND av.arrival_id=a.id
        AND vm.state='ready' AND vm.published AND vm.publication_authorized), '[]'::jsonb) AS videos
      ,coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'alt',p.alt,'displayOrder',p.display_order,'width',main.width,'height',main.height,
        'src','/public/automotive/arrivals/'||p.organization_id||'/'||p.arrival_id||'/photos/'||p.id||'/medium') ORDER BY p.display_order)
        FROM platform.upcoming_arrival_photos p JOIN platform.upcoming_arrival_photo_variants main
          ON main.organization_id=p.organization_id AND main.arrival_id=p.arrival_id AND main.photo_id=p.id AND main.variant='main'
        WHERE p.organization_id=a.organization_id AND p.arrival_id=a.id AND p.publication_authorized),'[]'::jsonb) AS photos
      FROM platform.upcoming_arrivals a LEFT JOIN platform.vehicle_brands b ON b.organization_id=a.organization_id AND b.id=a.brand_id
      LEFT JOIN platform.vehicle_models m ON m.organization_id=a.organization_id AND m.id=a.model_id
      WHERE a.organization_id=${org} AND (${!publicOnly} OR (a.published AND NOT a.archived))
      ORDER BY a.display_order,a.created_at DESC,a.id`);
    return rows.map(row => ({ ...row, priceCents: row.priceCents === null ? null : Number(row.priceCents) }));
  }

  async saveArrival(org: string, actor: string, input: ArrivalInput, id?: string) {
    const videoIds = input.videoIds ?? [];
    if (videoIds.length && new Set(videoIds).size !== videoIds.length) throw new BadRequestException("Não repita vídeos no anúncio.");
    const savedId = await this.db.transaction(async tx => {
      let arrivalId = id;
      if (id) {
        const { rows } = await tx.execute(sql`UPDATE platform.upcoming_arrivals SET title=${input.title},category_id=${input.category ?? null},
          brand_id=${input.brandId ?? null},model_id=${input.modelId ?? null},model_year=${input.modelYear ?? null},mileage=${input.mileage ?? null},
          description=${input.description ?? null},expected_on=${input.expectedOn ?? null},estimated_price=${input.priceCents === null || input.priceCents === undefined ? null : input.priceCents / 100},
          featured=${input.featured ?? false},published=${input.published ?? false},archived=${input.archived ?? false},
          display_order=${input.displayOrder ?? 0},revision=revision+1,updated_by=${actor},updated_at=now()
          WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} AND converted_vehicle_id IS NULL RETURNING id`);
        if (!rows.length) throw new ConflictException("O anúncio mudou ou já foi convertido em veículo.");
      } else {
        const { rows: [created] } = await tx.execute(sql`INSERT INTO platform.upcoming_arrivals
          (organization_id,title,category_id,brand_id,model_id,model_year,mileage,description,expected_on,estimated_price,featured,published,archived,display_order,created_by,updated_by)
          VALUES (${org},${input.title},${input.category ?? null},${input.brandId ?? null},${input.modelId ?? null},${input.modelYear ?? null},${input.mileage ?? null},
            ${input.description ?? null},${input.expectedOn ?? null},${input.priceCents === null || input.priceCents === undefined ? null : input.priceCents / 100},
            ${input.featured ?? false},${input.published ?? false},${input.archived ?? false},${input.displayOrder ?? 0},${actor},${actor}) RETURNING id`);
        arrivalId = String(created.id);
      }
      if (!arrivalId) throw new Error("ID do anúncio ausente.");
      if (videoIds.length) {
        const { rows: valid } = await tx.execute(sql`SELECT id FROM platform.video_media WHERE organization_id=${org} AND id IN (${sql.join(videoIds.map(v => sql`${v}`), sql`, `)}) AND state <> 'removed'`);
        if (valid.length !== videoIds.length) throw new BadRequestException("Um ou mais vídeos não pertencem à organização ou foram removidos.");
      }
      await tx.execute(sql`DELETE FROM platform.upcoming_arrival_videos WHERE organization_id=${org} AND arrival_id=${arrivalId}`);
      for (const [order, videoId] of videoIds.entries()) await tx.execute(sql`INSERT INTO platform.upcoming_arrival_videos (organization_id,arrival_id,video_id,display_order)
        VALUES (${org},${arrivalId},${videoId},${order})`);
      return arrivalId;
    });
    return (await this.arrivals(org)).find(item => item.id === savedId);
  }

  async archiveArrival(org: string, id: string, actor: string, revision: number) {
    const { rows } = await this.db.execute(sql`UPDATE platform.upcoming_arrivals SET archived=true,published=false,revision=revision+1,updated_by=${actor},updated_at=now()
      WHERE organization_id=${org} AND id=${id} AND revision=${revision} RETURNING id`);
    if (!rows.length) throw new ConflictException("O anúncio mudou. Atualize a lista.");
    return { id, archived: true };
  }

  async convertArrival(org: string, id: string, actor: string) {
    return this.db.transaction(async tx => {
      const { rows: [arrival] } = await tx.execute(sql`SELECT a.* FROM platform.upcoming_arrivals a WHERE a.organization_id=${org} AND a.id=${id} FOR UPDATE`);
      if (!arrival) throw new NotFoundException("Chegada não encontrada.");
      if (arrival.converted_vehicle_id) return this.vehicles.detail(org, String(arrival.converted_vehicle_id), false);
      const stockCode = `ARR-${String(arrival.id).replaceAll("-", "").slice(0, 20).toUpperCase()}`;
      const { rows: existing } = await tx.execute(sql`SELECT id FROM platform.vehicles WHERE organization_id=${org} AND stock_code=${stockCode}`);
      let vehicleId: string;
      if (existing[0]) vehicleId = String(existing[0].id);
      else {
        const priceCents = arrival.estimated_price === null ? null : Math.round(Number(arrival.estimated_price) * 100);
        const vehicle = await this.vehicles.create(org, actor, { stockCode, category: arrival.category_id === null ? null : String(arrival.category_id),
          brandId: arrival.brand_id === null ? null : String(arrival.brand_id), modelId: arrival.model_id === null ? null : String(arrival.model_id),
          manufactureYear: null, modelYear: arrival.model_year === null ? null : Number(arrival.model_year), mileage: arrival.mileage === null ? null : Number(arrival.mileage),
          price: priceCents, description: arrival.description === null ? null : String(arrival.description), featured: Boolean(arrival.featured) });
        vehicleId = String(vehicle.id);
      }
      await tx.execute(sql`INSERT INTO platform.vehicle_videos (organization_id,vehicle_id,video_id,display_order)
        SELECT organization_id,${vehicleId},video_id,display_order FROM platform.upcoming_arrival_videos WHERE organization_id=${org} AND arrival_id=${id}
        ON CONFLICT DO NOTHING`);
      await this.arrivalMedia.copyToVehicle(tx, org, id, vehicleId, actor);
      const { rows: relatedLeads } = await tx.execute<{ id: string }>(sql`
        UPDATE platform.automotive_leads SET related_vehicle_id=${vehicleId},
          vehicle_snapshot=(SELECT jsonb_build_object('slug',v.slug,'brand',b.name,'model',m.name,'version',v.version,
            'manufactureYear',v.manufacture_year,'modelYear',v.model_year,'status',v.commercial_status)
            FROM platform.vehicles v LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
            LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id
            WHERE v.organization_id=${org} AND v.id=${vehicleId}),revision=revision+1,updated_at=now()
        WHERE organization_id=${org} AND upcoming_arrival_id=${id} AND related_vehicle_id IS DISTINCT FROM ${vehicleId}
        RETURNING id`);
      for (const lead of relatedLeads) await tx.execute(sql`INSERT INTO platform.automotive_lead_events
        (organization_id,lead_id,actor_id,event_type,new_state)
        VALUES (${org},${lead.id},${actor},'arrival_converted',${JSON.stringify({ vehicleId, arrivalId: id })}::jsonb)`);
      await tx.execute(sql`UPDATE platform.upcoming_arrivals SET converted_vehicle_id=${vehicleId},revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${org} AND id=${id}`);
      return this.vehicles.detail(org, vehicleId, false);
    });
  }

  async settings(org: string) {
    const { rows: [row] } = await this.db.execute(sql`SELECT organization_id AS "organizationId",enabled,weekdays,
      to_char(opening_time,'HH24:MI') AS "openingTime",to_char(closing_time,'HH24:MI') AS "closingTime",duration_minutes AS "durationMinutes",
      notice_hours AS "noticeHours",advance_days AS "advanceDays",capacity,to_json(blocked_dates) AS "blockedDates",revision
      FROM platform.visit_schedule_settings WHERE organization_id=${org}`);
    return row ?? { organizationId: org, enabled: false, weekdays: [1, 2, 3, 4, 5, 6], openingTime: "09:00", closingTime: "18:00",
      durationMinutes: 60, noticeHours: 4, advanceDays: 60, capacity: 1, blockedDates: [], revision: 0 };
  }

  async saveSettings(org: string, actor: string, input: VisitSettings) {
    const { rows: [row] } = await this.db.execute(sql`INSERT INTO platform.visit_schedule_settings
      (organization_id,enabled,weekdays,opening_time,closing_time,duration_minutes,notice_hours,advance_days,capacity,blocked_dates,revision,updated_by)
      VALUES (${org},${input.enabled},ARRAY[${sql.join(input.weekdays.map(day => sql`${day}`), sql`, `)}]::smallint[],${input.openingTime},${input.closingTime},${input.durationMinutes},${input.noticeHours},
        ${input.advanceDays},${input.capacity},ARRAY[${sql.join(input.blockedDates.map(day => sql`${day}`), sql`, `)}]::date[],1,${actor})
      ON CONFLICT (organization_id) DO UPDATE SET enabled=excluded.enabled,weekdays=excluded.weekdays,opening_time=excluded.opening_time,
        closing_time=excluded.closing_time,duration_minutes=excluded.duration_minutes,notice_hours=excluded.notice_hours,advance_days=excluded.advance_days,
        capacity=excluded.capacity,blocked_dates=excluded.blocked_dates,revision=platform.visit_schedule_settings.revision+1,updated_by=excluded.updated_by,updated_at=now()
      WHERE platform.visit_schedule_settings.revision=${input.revision}
      RETURNING organization_id AS "organizationId",enabled,weekdays,to_char(opening_time,'HH24:MI') AS "openingTime",
        to_char(closing_time,'HH24:MI') AS "closingTime",duration_minutes AS "durationMinutes",notice_hours AS "noticeHours",advance_days AS "advanceDays",
        capacity,to_json(blocked_dates) AS "blockedDates",revision`);
    if (!row) throw new ConflictException("A configuração mudou. Atualize antes de salvar.");
    return row;
  }

  private async validVisitSlot(tx: Parameters<Parameters<DB["transaction"]>[0]>[0], org: string, timestamp: string, requireCapacity: boolean, excludeId?: string, requireEnabled = true) {
    const settings = await this.settings(org);
    if (requireEnabled && !settings.enabled) throw new ConflictException("O agendamento de visitas está desativado.");
    const { rows: [slot] } = await tx.execute(sql`SELECT ${timestamp}::timestamptz AT TIME ZONE 'America/Sao_Paulo' AS local_time,
      to_char(${timestamp}::timestamptz AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS local_date,
      extract(isodow FROM ${timestamp}::timestamptz AT TIME ZONE 'America/Sao_Paulo')::int AS weekday,
      (${timestamp}::timestamptz AT TIME ZONE 'America/Sao_Paulo')::time AS local_clock,
      ${timestamp}::timestamptz AS instant`);
    const localDate = String(slot.local_date), weekdays = (settings.weekdays as number[]).map(Number), blockedDates = (settings.blockedDates as string[]).map(String);
    if (!weekdays.includes(Number(slot.weekday)) || blockedDates.includes(localDate) || String(slot.local_clock) < String(settings.openingTime) || String(slot.local_clock) >= String(settings.closingTime)) {
      throw new BadRequestException("A data ou horário está fora do expediente configurado.");
    }
    const instant = new Date(String(slot.instant)), now = Date.now();
    if (instant.getTime() < now + Number(settings.noticeHours) * 3_600_000 || instant.getTime() > now + Number(settings.advanceDays) * 86_400_000) {
      throw new BadRequestException("Escolha uma data dentro do prazo mínimo e máximo de agendamento.");
    }
    if (requireCapacity) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org + ":visits"},140211))`);
      const { rows: [count] } = await tx.execute(sql`SELECT count(*)::int AS count FROM platform.visit_appointments
        WHERE organization_id=${org} AND status IN ('confirmed','rescheduled') AND confirmed_at < ${timestamp}::timestamptz + (${Number(settings.durationMinutes)} * interval '1 minute')
          AND confirmed_at + (${Number(settings.durationMinutes)} * interval '1 minute') > ${timestamp}::timestamptz
          AND (${excludeId ?? null}::uuid IS NULL OR id<>${excludeId ?? null})`);
      if (Number(count.count) >= Number(settings.capacity)) throw new ConflictException("Esse horário já atingiu a capacidade de visitas.");
    }
    return settings;
  }

  private async revalidate(tx:Tx,org:string,first:unknown,appointment?:string,arrival?:unknown){
    await lockRadar(tx,org);
    if(arrival){
      const {rows:[item]}=await tx.execute(sql`SELECT converted_vehicle_id FROM platform.upcoming_arrivals
       WHERE organization_id=${org} AND id=${arrival} FOR SHARE`);
      if(!item)throw new BadRequestException("Chegada inválida.");
      first=item.converted_vehicle_id;
    }
    if(first&&!(await tx.execute(sql`SELECT id FROM platform.vehicles WHERE organization_id=${org} AND id=${first} FOR SHARE`)).rows.length)
      throw new BadRequestException("Veículo inválido.");
    const {rows:[bad]}=await tx.execute(sql`SELECT v.id FROM platform.vehicles v ${showroomJoin}
    WHERE v.organization_id=${org} AND (v.id=${first??null} OR v.id IN (SELECT vehicle_id FROM platform.visit_vehicles
    WHERE organization_id=${org} AND appointment_id=${appointment??null})) AND
    (v.publication_status<>'published' OR v.archived_at IS NOT NULL OR (${visitReady}) IS NOT TRUE) LIMIT 1`);
    if(bad)throw new ConflictException("Confirme a presença e libere a apresentação de todos os veículos antes de confirmar.");
  }

  async submitVisit(org: string, input: VisitInput) {
    if (input.honeypot) return { accepted: true };
    return this.db.transaction(async tx => {
      await this.validVisitSlot(tx, org, input.desiredAt, false);
      if(input.additional?.length&&!input.vehicleSlug)throw new BadRequestException("Escolha um veículo principal.");
      const slugs=[...new Set([input.vehicleSlug,...input.additional??[]].filter((v):v is string=>Boolean(v)))];
      const vehicles=slugs.length?(await tx.execute(sql`SELECT id,slug FROM platform.vehicles WHERE organization_id=${org}
        AND slug IN (${sql.join(slugs.map(s=>sql`${s}`),sql`,`)}) AND publication_status='published' AND archived_at IS NULL
        AND commercial_status<>'sold' ORDER BY id FOR SHARE`)).rows:[];
      if(vehicles.length!==slugs.length)throw new NotFoundException("Revise os veículos selecionados.");
      let vehicleId = input.vehicleId;
      if (input.vehicleSlug) {
        const { rows: [vehicle] } = await tx.execute(sql`SELECT id FROM platform.vehicles WHERE organization_id=${org} AND slug=${input.vehicleSlug}
          AND publication_status='published' AND archived_at IS NULL`);
        if (!vehicle) throw new NotFoundException("Veículo indisponível para seleção.");
        vehicleId = String(vehicle.id);
      } else if (vehicleId) {
        const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicles WHERE organization_id=${org} AND id=${vehicleId} AND commercial_status<>'sold'
          AND publication_status='published' AND archived_at IS NULL`);
        if (!rows.length) throw new NotFoundException("Veículo indisponível para seleção.");
      }
      if (input.upcomingArrivalId) {
        const { rows } = await tx.execute(sql`SELECT 1 FROM platform.upcoming_arrivals WHERE organization_id=${org} AND id=${input.upcomingArrivalId} AND published AND NOT archived`);
        if (!rows.length) throw new NotFoundException("Chegada indisponível para seleção.");
      }
      const { rows: [created] } = await tx.execute(sql`INSERT INTO platform.visit_appointments
        (organization_id,lead_id,vehicle_id,upcoming_arrival_id,name,phone,email,purpose,observations,requested_at,submission_key)
        VALUES (${org},NULL,${vehicleId},${input.upcomingArrivalId},${input.name},${input.phone},${input.email},${input.purpose},${input.observations},${input.desiredAt},${input.submissionKey})
        ON CONFLICT (organization_id,submission_key) DO NOTHING RETURNING id`);
      if(created)for(const vehicle of vehicles)await tx.execute(sql`INSERT INTO platform.visit_vehicles(organization_id,appointment_id,vehicle_id,slug) VALUES(${org},${created.id},${vehicle.id},${vehicle.slug})`);
      if (created) await tx.execute(sql`INSERT INTO platform.visit_appointment_events (organization_id,appointment_id,event_type,new_state)
        VALUES (${org},${created.id},'requested',${JSON.stringify({ requestedAt: input.desiredAt })}::jsonb)`);
      return { accepted: true };
    });
  }

  async createManualVisit(org: string, actor: string, input: z.infer<typeof manualVisitInput>) {
    return this.db.transaction(async tx => {
      await this.validVisitSlot(tx, org, input.desiredAt, true, undefined, false);
      if(input.vehicleId||input.upcomingArrivalId)await this.revalidate(tx,org,input.vehicleId,undefined,input.upcomingArrivalId);
      if (input.leadId) {
        const { rows } = await tx.execute(sql`SELECT 1 FROM platform.automotive_leads WHERE organization_id=${org} AND id=${input.leadId}`);
        if (!rows.length) throw new NotFoundException("Interessado não encontrado.");
      }
      const { rows: [created] } = await tx.execute(sql`INSERT INTO platform.visit_appointments
        (organization_id,lead_id,vehicle_id,upcoming_arrival_id,name,phone,email,purpose,observations,requested_at,confirmed_at,status,submission_key,created_by,updated_by)
        VALUES (${org},${input.leadId ?? null},${input.vehicleId ?? null},${input.upcomingArrivalId ?? null},${input.name},${input.phone},${input.email},${input.purpose},
          ${input.observations},${input.desiredAt},${input.desiredAt},'confirmed',${randomUUID()},${actor},${actor})
        RETURNING id,status,requested_at AS "requestedAt",confirmed_at AS "confirmedAt",revision`);
      await tx.execute(sql`INSERT INTO platform.visit_appointment_events (organization_id,appointment_id,actor_id,event_type,new_state)
        VALUES (${org},${created.id},${actor},'confirmed',${JSON.stringify({ status: "confirmed", confirmedAt: input.desiredAt, createdManually: true })}::jsonb)`);
      return created;
    });
  }

  async appointments(org: string, query: z.infer<typeof appointmentQuery>) {
    const { rows } = await this.db.execute(sql`SELECT a.id,a.lead_id AS "leadId",a.vehicle_id AS "vehicleId",a.upcoming_arrival_id AS "upcomingArrivalId",
      a.name,a.phone,a.email,a.purpose,a.observations,a.requested_at AS "requestedAt",a.confirmed_at AS "confirmedAt",a.status,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('slug',s.slug,'visit',s.visit)),'[]') FROM (
       SELECT v.slug,${publicRoom} FROM platform.vehicles v ${showroomJoin} WHERE v.organization_id=a.organization_id
       AND (v.id=a.vehicle_id OR v.id=u.converted_vehicle_id OR v.id IN (SELECT vehicle_id FROM platform.visit_vehicles WHERE organization_id=a.organization_id AND appointment_id=a.id))) s) AS selection,
      a.internal_notes AS "internalNotes",a.revision,a.created_at AS "createdAt",v.slug AS "vehicleSlug",b.name AS brand,m.name AS model,u.title AS "arrivalTitle",
      coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'actorId',e.actor_id,'event',e.event_type,'previous',e.previous_state,'current',e.new_state,'createdAt',e.created_at)
        ORDER BY e.created_at,e.id) FROM platform.visit_appointment_events e WHERE e.organization_id=a.organization_id AND e.appointment_id=a.id),'[]'::jsonb) AS events
      FROM platform.visit_appointments a LEFT JOIN platform.vehicles v ON v.organization_id=a.organization_id AND v.id=a.vehicle_id
      LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
      LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id
      LEFT JOIN platform.upcoming_arrivals u ON u.organization_id=a.organization_id AND u.id=a.upcoming_arrival_id
      WHERE a.organization_id=${org} AND (${query.from ?? null}::timestamptz IS NULL OR coalesce(a.confirmed_at,a.requested_at)>=${query.from ?? null})
        AND (${query.to ?? null}::timestamptz IS NULL OR coalesce(a.confirmed_at,a.requested_at)<${query.to ?? null})
        AND (${query.status ?? null}::text IS NULL OR a.status=${query.status ?? null})
      ORDER BY coalesce(a.confirmed_at,a.requested_at),a.id`);
    return { items: rows.map(row => {
      const appointment = row as Record<string, unknown>;
      const events = Array.isArray(appointment.events) ? appointment.events.map(event => {
        const item = event as Record<string, unknown>;
        return { ...item, createdAt: timestampIso(item.createdAt) };
      }) : [];
      return { ...appointment, requestedAt: timestampIso(appointment.requestedAt), confirmedAt: timestampIso(appointment.confirmedAt),
        createdAt: timestampIso(appointment.createdAt), events };
    }) };
  }

  async changeAppointment(org: string, id: string, actor: string, input: AppointmentChange) {
    return this.db.transaction(async tx => {
      const { rows: [current] } = await tx.execute(sql`SELECT * FROM platform.visit_appointments WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
      if (!current) throw new NotFoundException("Agendamento não encontrado.");
      if (Number(current.revision) !== input.revision) throw new ConflictException("O agendamento mudou. Atualize antes de continuar.");
      const nextStatus = input.status ?? String(current.status);
      const allowed: Record<string, string[]> = { requested: ["confirmed", "cancelled"], confirmed: ["rescheduled", "completed", "cancelled", "no_show"], rescheduled: ["confirmed", "completed", "cancelled", "no_show"] };
      if (input.status && !(allowed[String(current.status)] ?? []).includes(input.status)) throw new ConflictException("Essa transição de status não é permitida.");
      const nextDate = nextStatus === "confirmed" ? (input.confirmedAt ?? current.confirmed_at ?? current.requested_at)
        : nextStatus === "rescheduled" ? input.confirmedAt : current.confirmed_at;
      if (["confirmed", "rescheduled"].includes(nextStatus)) {
        await this.revalidate(tx,org,current.vehicle_id,id,current.upcoming_arrival_id);
        if (!nextDate) throw new BadRequestException("Informe a data e o horário confirmados.");
        await this.validVisitSlot(tx, org, new Date(String(nextDate)).toISOString(), true, id);
      }
      const { rows: [updated] } = await tx.execute(sql`UPDATE platform.visit_appointments SET status=${nextStatus},
        confirmed_at=${nextDate ?? null},
        internal_notes=CASE WHEN ${input.internalNotes !== undefined} THEN ${input.internalNotes ?? null} ELSE internal_notes END,
        revision=revision+1,updated_by=${actor},updated_at=now() WHERE organization_id=${org} AND id=${id}
        RETURNING id,status,requested_at AS "requestedAt",confirmed_at AS "confirmedAt",internal_notes AS "internalNotes",revision`);
      await tx.execute(sql`INSERT INTO platform.visit_appointment_events (organization_id,appointment_id,actor_id,event_type,previous_state,new_state)
        VALUES (${org},${id},${actor},${input.status ?? "note_changed"},${JSON.stringify({ status: current.status, requestedAt: current.requested_at, confirmedAt: current.confirmed_at, internalNotes: current.internal_notes })}::jsonb,
          ${JSON.stringify({ status: nextStatus, requestedAt: updated.requestedAt, confirmedAt: updated.confirmedAt, internalNotes: updated.internalNotes })}::jsonb)`);
      return updated;
    });
  }

  async promotion(business: "automotive" | "martial-arts", org: string, publicOnly = false) {
    const db = business === "automotive" ? this.db : this.database.connections.martialArts.db;
    const { rows: [row] } = await db.execute(sql`SELECT p.enabled,p.eyebrow,p.heading,p.description,p.destination_url AS "destinationUrl",p.cta_label AS "ctaLabel",
      p.video_id AS "videoId",p.revision,v.source_type AS "sourceType",v.external_url AS "externalUrl",v.title AS "videoTitle",v.poster_alt AS "posterAlt",
      v.poster_key AS "posterKey",v.state AS "videoState",v.published AS "videoPublished",v.publication_authorized AS "videoAuthorized"
      FROM platform.cross_promotion_settings p LEFT JOIN platform.video_media v ON v.organization_id=p.organization_id AND v.id=p.video_id
      WHERE p.organization_id=${org} AND (${!publicOnly} OR (p.enabled AND v.state='ready' AND v.published AND v.publication_authorized))`);
    if (!row) return null;
    return { ...row, ...(publicOnly ? {} : { videoAuthorized: undefined }),
      posterUrl: row.posterKey ? `/public/${business}/${org}/videos/${row.videoId}/poster` : null,
      playbackUrl: row.sourceType === "upload" && row.videoState === "ready" ? `/public/${business}/${org}/videos/${row.videoId}/playback` : null };
  }

  async savePromotion(business: "automotive" | "martial-arts", org: string, actor: string, input: Promotion) {
    const db = business === "automotive" ? this.db : this.database.connections.martialArts.db;
    let destination: URL;
    try { destination = new URL(input.destinationUrl); } catch { throw new BadRequestException("Informe um endereço de destino válido."); }
    if (!(destination.protocol === "https:" || (destination.protocol === "http:" && ["localhost", "127.0.0.1"].includes(destination.hostname)))) {
      throw new BadRequestException("O destino deve usar HTTPS ou localhost no ambiente de desenvolvimento.");
    }
    if (input.enabled && !input.videoId) throw new BadRequestException("Escolha um vídeo institucional antes de ativar a seção.");
    if (input.enabled && input.videoId) {
      const { rows } = await db.execute(sql`SELECT 1 FROM platform.video_media WHERE organization_id=${org} AND id=${input.videoId}
        AND state='ready' AND published AND publication_authorized`);
      if (!rows.length) throw new ConflictException("Publique e autorize o vídeo antes de ativar a promoção.");
    }
    const { rows: [row] } = await db.execute(sql`INSERT INTO platform.cross_promotion_settings
      (organization_id,enabled,eyebrow,heading,description,destination_url,cta_label,video_id,revision,updated_by)
      VALUES (${org},${input.enabled},${input.eyebrow},${input.heading},${input.description},${input.destinationUrl},${input.ctaLabel},${input.videoId},1,${actor})
      ON CONFLICT (organization_id) DO UPDATE SET enabled=excluded.enabled,eyebrow=excluded.eyebrow,heading=excluded.heading,description=excluded.description,
        destination_url=excluded.destination_url,cta_label=excluded.cta_label,video_id=excluded.video_id,revision=platform.cross_promotion_settings.revision+1,
        updated_by=excluded.updated_by,updated_at=now() WHERE platform.cross_promotion_settings.revision=${input.revision}
      RETURNING enabled,eyebrow,heading,description,destination_url AS "destinationUrl",cta_label AS "ctaLabel",video_id AS "videoId",revision`);
    if (!row) throw new ConflictException("A promoção mudou. Atualize antes de salvar.");
    return row;
  }
}
