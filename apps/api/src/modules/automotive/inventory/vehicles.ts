import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { lockRadar, reconcileVehicleRadar } from "../radar/persistence.js";
import { VehicleMedia } from "../media/service.js";
import {current as latestRecord,append,showroomJoin,visitReady,reduction,publicRoom,collectionMatch} from "../commercial/records.js";
import { publicBodyTypes } from "./contracts.js";
import type { dashboardFilters, adminList, publicList, draft, patch, commercialStatus, vehicleFields } from "./contracts.js";
import { conditions, databaseError, missing, pageResult, searchValue, type Fragment } from "./sql.js";

type Db = DatabaseService["connections"]["automotive"]["db"];
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Field = keyof z.infer<typeof vehicleFields>;
type Status = z.infer<typeof commercialStatus>;
type Vehicle = Record<string, unknown> & Required<z.infer<typeof vehicleFields>> & {
  id: string; revision: number; stockCode: string; status: Status;
  publication: "draft" | "published" | "hidden"; coverId: string | null;
  archivedAt: Date | null; publishedAt: Date | null; soldAt: Date | null;
};
type Mutation = { type: "update"; fields: z.infer<typeof patch> } |
  { type: "publish" | "hide" | "archive" } |
  { type: "status"; status: Status; reason?: string };

const columns: Record<Field, string> = {
  slug: "slug", category: "category_key", brandId: "brand_id", modelId: "model_id",
  version: "version", manufactureYear: "manufacture_year", modelYear: "model_year", mileage: "mileage",
  price: "price_cents", color: "color", fuel: "fuel", transmission: "transmission", engine: "engine",
  description: "description", bodyType: "body_type", doors: "doors", displacementCc: "displacement_cc",
  licensePlate: "license_plate", featured: "featured",
};
const availability = sql`CASE v.commercial_status WHEN 'available' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END`;
const visible = sql`v.publication_status='published' AND v.archived_at IS NULL`;
const adminProjection = sql`v.id, v.stock_code AS "stockCode", v.revision,
  ${sql.join(Object.entries(columns).map(([field, column]) => sql`
    ${field === "price" ? sql`to_jsonb(v.price_cents)` : sql`v.${sql.identifier(column)}`} AS ${sql.identifier(field)}
  `), sql`, `)},
  v.commercial_status AS status, v.publication_status AS publication, v.cover_id AS "coverId",
  v.created_at AS "createdAt", v.updated_at AS "updatedAt", v.published_at AS "publishedAt",
  v.sold_at AS "soldAt", v.archived_at AS "archivedAt"`;
const catalogJoins = sql`
  LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
  LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id
`;

function editValues(data: z.infer<typeof vehicleFields>) {
  return (Object.keys(columns) as Field[]).flatMap((field) =>
    data[field] === undefined ? [] : [[columns[field], data[field]] as const]);
}

function yearRules({ manufactureYear, modelYear }: Pick<Vehicle, "manufactureYear" | "modelYear">) {
  if (manufactureYear != null && modelYear != null && (modelYear < manufactureYear - 1 || modelYear > manufactureYear + 2)) {
    throw new BadRequestException("Ano-modelo incompatível com o ano de fabricação.");
  }
}

function snapshot(vehicle: Vehicle) {
  return { revision: vehicle.revision, status: vehicle.status, publication: vehicle.publication, archived: Boolean(vehicle.archivedAt) };
}

@Injectable()
export class Vehicles {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(VehicleMedia) private readonly media: VehicleMedia,
  ) {}
  private get db() { return this.database.connections.automotive.db; }

  async dashboard(org: string, filters: z.infer<typeof dashboardFilters>) {
    const { rows: [row] } = await this.db.execute(sql`
      WITH bounds AS (
        SELECT coalesce(${filters.from ?? null}::date,
          (date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo') - interval '5 months')::date) AS start_day,
          coalesce(${filters.to ?? null}::date,(now() AT TIME ZONE 'America/Sao_Paulo')::date) AS end_day
      ), vehicles AS (
        SELECT commercial_status, publication_status, archived_at,
          (created_at AT TIME ZONE 'America/Sao_Paulo')::date AS created,
          (sold_at AT TIME ZONE 'America/Sao_Paulo')::date AS sold
        FROM platform.vehicles WHERE organization_id=${org}
      ), movements AS (
        SELECT created AS day, 1 AS added, 0 AS sale FROM vehicles, bounds WHERE created BETWEEN start_day AND end_day
        UNION ALL
        SELECT sold, 0, 1 FROM vehicles, bounds WHERE sold BETWEEN start_day AND end_day
      ), daily AS (
        SELECT start_day+n AS day, coalesce(sum(added),0) AS additions, coalesce(sum(sale),0) AS sales
        FROM bounds CROSS JOIN generate_series(0,CASE WHEN end_day-start_day < 32 THEN end_day-start_day ELSE -1 END) n
        LEFT JOIN movements ON movements.day=start_day+n GROUP BY start_day,n
      ), monthly AS (
        SELECT month, coalesce(sum(added),0) AS additions, coalesce(sum(sale),0) AS sales
        FROM bounds CROSS JOIN generate_series(date_trunc('month',start_day::timestamp),
          date_trunc('month',end_day::timestamp), interval '1 month') month
        LEFT JOIN movements ON date_trunc('month',day::timestamp)=month GROUP BY month
      )
      SELECT count(*) FILTER (WHERE commercial_status='available')::int AS available,
        count(*) FILTER (WHERE commercial_status='reserved')::int AS reserved,
        count(*) FILTER (WHERE commercial_status='sold')::int AS sold,
        coalesce((SELECT jsonb_agg(jsonb_build_object('date',day,'sales',sales,'additions',additions)
          ORDER BY day) FROM daily),'[]') AS days,
        (SELECT jsonb_agg(jsonb_build_object('date',month::date,'sales',sales,'additions',additions)
          ORDER BY month) FROM monthly) AS months
      FROM vehicles WHERE archived_at IS NULL
        AND (${filters.publication ?? null}::text IS NULL OR publication_status=${filters.publication ?? null})
    `);
    return row;
  }

  async list(org: string, query: z.infer<typeof adminList> | z.infer<typeof publicList>, isPublic: boolean) {
    try {
      const parts = [sql`v.organization_id=${org}`];
      if (isPublic) parts.push(visible);
      if ("featured" in query && query.featured !== undefined) parts.push(sql`v.featured=${query.featured}`);
      if ("onsite" in query&&query.onsite) parts.push(visitReady);
      if ("reduced" in query&&query.reduced) parts.push(reduction);
      if ("newly" in query&&query.newly) parts.push(sql`v.commercial_status='available' AND v.published_at>=now()-(
        SELECT (payload->>'days')::integer FROM platform.commercial_current WHERE organization_id=v.organization_id AND kind='settings' AND id=v.organization_id)*interval '1 day'`);
      if ("collection" in query&&query.collection) parts.push(sql`EXISTS(SELECT 1 FROM platform.commercial_current col WHERE col.organization_id=v.organization_id AND col.kind='collection' AND col.id=${query.collection} AND col.payload->>'published'='true' AND ${collectionMatch})`);
      if ("fuel" in query && query.fuel) parts.push(sql`v.fuel=${query.fuel}`);
      if ("transmission" in query && query.transmission) parts.push(sql`v.transmission=${query.transmission}`);
      if (query.category) parts.push(sql`v.category_key=${query.category}`);
      if (query.status) parts.push(sql`v.commercial_status=${query.status}`);
      if (query.minPrice !== undefined) parts.push(sql`v.price_cents>=${query.minPrice}`);
      if (query.maxPrice !== undefined) parts.push(sql`v.price_cents<=${query.maxPrice}`);
      if (query.search) {
        const term = searchValue(query.search);
        parts.push(sql`(b.name ILIKE ${term} OR m.name ILIKE ${term} OR v.version ILIKE ${term}
          ${isPublic ? sql`` : sql`OR v.stock_code ILIKE ${term}`})`);
      }
      if ("bodyType" in query && query.bodyType) {
        const aliases = publicBodyTypes[query.bodyType];
        parts.push(sql`lower(btrim(v.body_type)) IN (${sql.join(aliases.map((value) => sql`${value}`), sql`, `)})`);
      }
      if ("brand" in query && query.brand) parts.push(sql`b.name ILIKE ${searchValue(query.brand)}`);
      if ("model" in query && query.model) parts.push(sql`m.name ILIKE ${searchValue(query.model)}`);
      if ("brandId" in query && query.brandId) parts.push(sql`v.brand_id=${query.brandId}`);
      if ("modelId" in query && query.modelId) parts.push(sql`v.model_id=${query.modelId}`);
      if ("publication" in query && query.publication) parts.push(sql`v.publication_status=${query.publication}`);
      if ("archived" in query && query.archived !== undefined) {
        parts.push(query.archived ? sql`v.archived_at IS NOT NULL` : sql`v.archived_at IS NULL`);
      }
      const recent = isPublic ? sql`v.published_at DESC, v.slug` : sql`v.updated_at DESC, v.id`;
      const order = {
        recent, availability: sql`${availability}, ${recent}`,
        "price-asc": sql`v.price_cents ASC NULLS LAST, ${recent}`,
        "price-desc": sql`v.price_cents DESC NULLS LAST, ${recent}`,
      }[query.sort ?? (isPublic ? "availability" : "recent")];
      const { rows } = await this.db.execute(sql`
        SELECT ${isPublic ? this.publicProjection() : this.adminDetails()}
        FROM platform.vehicles v ${catalogJoins} ${isPublic ? this.coverJoin() : sql``} ${isPublic?showroomJoin:sql``}
        ${conditions(parts)} ORDER BY ${order}
        LIMIT ${query.pageSize + 1} OFFSET ${(query.page - 1) * query.pageSize}
      `);
      return pageResult(rows, query.page, query.pageSize);
    } catch (error) { databaseError(error); }
  }

  async publicBrands(org: string) {
    try {
      const { rows } = await this.db.execute<{ name: string }>(sql`
        SELECT DISTINCT b.name FROM platform.vehicles v
        JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
        ${this.coverJoin()} WHERE v.organization_id=${org} AND ${visible} ORDER BY b.name
      `);
      return rows.map(({ name }) => name);
    } catch (error) { databaseError(error); }
  }

  async detail(org: string, key: string, isPublic: boolean) {
    try {
      const { rows: [row] } = await this.db.execute(sql`
        SELECT ${isPublic ? this.publicProjection(true) : this.adminDetails()}
        FROM platform.vehicles v ${catalogJoins} ${isPublic ? this.coverJoin() : sql``} ${isPublic?showroomJoin:sql``}
        WHERE v.organization_id=${org} AND ${isPublic ? sql`v.slug=${key} AND ${visible}` : sql`v.id=${key}`}
      `);
      if (!row) throw missing();
      return row;
    } catch (error) { databaseError(error); }
  }

  async history(org: string, id: string, { page, pageSize }: { page: number; pageSize: number }) {
    try {
      const { rows: [vehicle] } = await this.db.execute(sql`
        SELECT 1 FROM platform.vehicles WHERE organization_id=${org} AND id=${id}
      `);
      if (!vehicle) throw missing();
      const { rows } = await this.db.execute<{ actorId: string }>(sql`
        SELECT e.id, e.actor_id AS "actorId", e.event_type AS event, e.created_at AS "createdAt", e.reason,
          e.previous_state AS previous, e.new_state AS current
        FROM platform.vehicle_events e
        WHERE e.organization_id=${org} AND e.vehicle_id=${id}
        ORDER BY e.created_at DESC, (e.new_state->>'revision')::integer DESC, e.id DESC
        LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
      `);
      const ids = [...new Set(rows.map(({ actorId }) => actorId))];
      const accounts = ids.length ? (await this.database.connections.core.db.execute<{ id: string; name: string }>(sql`
        SELECT id,name FROM platform.users WHERE id IN (${sql.join(ids.map((actorId) => sql`${actorId}`), sql`, `)})
      `)).rows : [];
      const names = new Map(accounts.map(({ id, name }) => [id, name]));
      return pageResult(rows.map(({ actorId, ...row }) => ({ ...row, actorName: names.get(actorId) ?? null })), page, pageSize);
    } catch (error) { databaseError(error); }
  }

  async create(org: string, actor: string, data: z.infer<typeof draft>, transaction?:Transaction) {
    try {
      const run=async (tx:Transaction) => {
        yearRules({ manufactureYear: data.manufactureYear ?? null, modelYear: data.modelYear ?? null });
        await this.validateCatalog(tx, org, data);
        const edits = editValues(data);
        const stockCode = data.stockCode ?? randomUUID().toUpperCase();
        const { rows: [row] } = await tx.execute<Vehicle>(sql`
          INSERT INTO platform.vehicles AS v (organization_id, stock_code
            ${edits.length ? sql`, ${sql.join(edits.map(([column]) => sql.identifier(column)), sql`, `)}` : sql``})
          VALUES (${org}, ${stockCode}
            ${edits.length ? sql`, ${sql.join(edits.map(([, value]) => sql`${value}`), sql`, `)}` : sql``})
          RETURNING ${adminProjection}
        `);
        await this.features(tx, org, row, data.featureIds);
        await this.event(tx, org, actor, row, "created");
        return this.mutationResult(tx, org, row.id);
      };
      return await (transaction?run(transaction):this.db.transaction(run));
    } catch (error) { databaseError(error); }
  }

  async change(org: string, actor: string, id: string, revision: number, mutation: Mutation, transaction?:Transaction) {
    try {
      const run=async (tx:Transaction) => {
        await lockRadar(tx, org);
        const { rows: [current] } = await tx.execute<Vehicle>(sql`
          SELECT ${adminProjection} FROM platform.vehicles v WHERE organization_id=${org} AND id=${id} FOR UPDATE
        `);
        if (!current) throw missing();
        if (current.revision !== revision) throw new ConflictException("Versão desatualizada.");
        if (current.archivedAt) throw new ConflictException("Veículo arquivado.");
        const edits: Fragment[] = [];
        let event: string;
        let reason: string | undefined;
        if (mutation.type === "update") {
          const next = { ...current, ...mutation.fields };
          yearRules(next);
          if (current.publishedAt && next.slug !== current.slug) throw new ConflictException("Slug já publicado.");
          if (next.category !== current.category || next.modelId !== current.modelId || next.brandId !== current.brandId) {
            await this.validateCatalog(tx, org, next);
          }
          if (next.publication === "published") await this.publicationRules(tx, org, next);
          await this.features(tx, org, next, mutation.fields.featureIds);
          edits.push(...editValues(mutation.fields).map(([column, value]) => sql`${sql.identifier(column)}=${value}`));
          event = "updated";
        } else if (mutation.type === "publish") {
          if (current.publication === "published") throw new ConflictException("Veículo já publicado.");
          await this.validateCatalog(tx, org, current);
          await this.publicationRules(tx, org, current);
          edits.push(sql`publication_status='published'`, sql`published_at=coalesce(published_at, now())`);
          event = "published";
        } else if (mutation.type === "hide") {
          if (current.publication !== "published") throw new ConflictException("Veículo ainda não está publicado.");
          edits.push(sql`publication_status='hidden'`);
          event = "hidden";
        } else if (mutation.type === "archive") {
          edits.push(sql`publication_status='hidden'`, sql`archived_at=now()`);
          event = "archived";
        } else if (mutation.type === "status") {
          reason = mutation.reason;
          if(reason){
            const prior=await latestRecord(tx,org,"sale",id);
            if(prior&&!prior.payload.voided){
              await append(tx,org,"sale",actor,{...prior,payload:{...prior.payload,voided:true,reason}});
              const related=prior.parent&&await latestRecord(tx,org,"deal",prior.parent);
              if(related)await append(tx,org,"deal",actor,{...related,payload:{...related.payload,stage:"Em negociação"}});
            }
          }
          const valid = current.status !== mutation.status && (reason ? current.status === "sold" : current.status !== "sold");
          if (!valid) throw new ConflictException("Transição comercial inválida.");
          edits.push(sql`commercial_status=${mutation.status}`,
            mutation.status === "sold" ? sql`sold_at=now()` : sql`sold_at=NULL`);
          event = reason ? "status_corrected" : "status_changed";
        } else {
          throw new BadRequestException("Operação inválida.");
        }
        const { rows: [row] } = await tx.execute<Vehicle>(sql`
          UPDATE platform.vehicles AS v SET ${sql.join([...edits, sql`revision=revision+1`, sql`updated_at=now()`], sql`, `)}
          WHERE organization_id=${org} AND id=${id} RETURNING ${adminProjection}
        `);
        if(current.price!==row.price||current.publication!==row.publication||current.status!==row.status){
          const previous=await latestRecord(tx,org,"price",id);
          await append(tx,org,"price",actor,{id,revision:previous?.revision??0,vehicle:id,parent:null,payload:{
            previous:current.price,next:row.price,published:current.publication==="published"&&row.publication==="published"&&current.status==="available"&&row.status==="available"&&current.price!==row.price
          }});
        }
        await this.event(tx, org, actor, row, event, current, reason);
        await reconcileVehicleRadar(tx, org, row.id);
        return this.mutationResult(tx, org, row.id);
      };
      return await (transaction?run(transaction):this.db.transaction(run));
    } catch (error) { databaseError(error); }
  }

  private async validateCatalog(tx: Transaction, org: string, input: z.infer<typeof vehicleFields>) {
    if (input.category) {
      const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_categories WHERE key=${input.category}`);
      if (!rows.length) throw new BadRequestException("Categoria inválida.");
    }
    if (input.brandId) {
      const { rows } = await tx.execute(sql`
        SELECT 1 FROM platform.vehicle_brands WHERE organization_id=${org} AND id=${input.brandId} AND active FOR SHARE
      `);
      if (!rows.length) throw new BadRequestException("Marca indisponível.");
    }
    if (input.modelId) {
      if (!input.brandId || !input.category) throw new BadRequestException("Informe marca e categoria para selecionar um modelo.");
      const { rows } = await tx.execute(sql`
        SELECT 1 FROM platform.vehicle_models m
        JOIN platform.vehicle_model_categories c ON c.organization_id=m.organization_id AND c.model_id=m.id
        WHERE m.organization_id=${org} AND m.brand_id=${input.brandId} AND m.id=${input.modelId}
          AND c.category_key=${input.category} AND m.active FOR SHARE OF m, c
      `);
      if (!rows.length) throw new BadRequestException("Modelo incompatível ou indisponível.");
    }
  }

  private async publicationRules(tx: Transaction, org: string, vehicle: Vehicle) {
    const required = ["slug", "category", "brandId", "modelId", "manufactureYear", "modelYear", "mileage",
      "color", "fuel", "transmission", "description"] as const;
    const fields: string[] = required.filter((field) => vehicle[field] == null);
    if (!vehicle.price || vehicle.price <= 0) fields.push("price");
    if (vehicle.category) {
      const { rows: [rules] } = await tx.execute<{ requires_body: boolean; requires_displacement: boolean }>(sql`
        SELECT requires_body, requires_displacement FROM platform.vehicle_categories WHERE key=${vehicle.category}
      `);
      if (rules?.requires_body && !vehicle.bodyType) fields.push("bodyType");
      if (rules?.requires_displacement && vehicle.fuel !== "electric" && !vehicle.displacementCc) fields.push("displacementCc");
    }
    if (fields.length) throw new BadRequestException({ message: "Preencha os campos obrigatórios para publicação.", fields });
    if (!vehicle.coverId) throw new ConflictException("Publicação exige capa verificada.");
    await this.media.verifyCover(tx, org, vehicle.id, vehicle.coverId);
  }

  private async features(tx: Transaction, org: string, vehicle: Vehicle, ids?: string[]) {
    const { rows: existing } = await tx.execute<{ id: string }>(sql`
      SELECT feature_id AS id FROM platform.vehicle_feature_links WHERE organization_id=${org} AND vehicle_id=${vehicle.id}
    `);
    const previous = new Set(existing.map(({ id }) => id));
    const desired = new Set(ids ?? previous);
    for (const id of desired) {
      const { rows } = await tx.execute(sql`
        SELECT 1 FROM platform.vehicle_features WHERE organization_id=${org} AND id=${id}
          AND (category_key IS NULL OR category_key=${vehicle.category}) AND (active OR ${previous.has(id)}) FOR SHARE
      `);
      if (!rows.length) throw new BadRequestException("Equipamento incompatível ou indisponível.");
      if (!previous.has(id)) await tx.execute(sql`
        INSERT INTO platform.vehicle_feature_links (organization_id, vehicle_id, feature_id) VALUES (${org}, ${vehicle.id}, ${id})
      `);
    }
    for (const id of previous) if (!desired.has(id)) await tx.execute(sql`
      DELETE FROM platform.vehicle_feature_links WHERE organization_id=${org} AND vehicle_id=${vehicle.id} AND feature_id=${id}
    `);
  }

  private async event(tx: Transaction, org: string, actor: string, next: Vehicle, event: string, previous?: Vehicle, reason?: string) {
    await tx.execute(sql`
      INSERT INTO platform.vehicle_events (organization_id, vehicle_id, actor_id, event_type, previous_state, new_state, reason)
      VALUES (${org}, ${next.id}, ${actor}, ${event}, ${previous ? JSON.stringify(snapshot(previous)) : null}::jsonb,
        ${JSON.stringify(snapshot(next))}::jsonb, ${reason ?? null})
    `);
  }

  private async mutationResult(tx: Transaction, org: string, id: string) {
    const { rows: [row] } = await tx.execute(sql`
      SELECT ${this.adminDetails()} FROM platform.vehicles v ${catalogJoins} WHERE v.organization_id=${org} AND v.id=${id}
    `);
    return row;
  }

  private adminDetails() {
    return sql`${adminProjection}, b.name AS brand, m.name AS model,
      coalesce((SELECT jsonb_agg(l.feature_id ORDER BY l.feature_id) FROM platform.vehicle_feature_links l
        WHERE l.organization_id=v.organization_id AND l.vehicle_id=v.id), '[]'::jsonb) AS "featureIds",
      coalesce((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) ORDER BY f.normalized_name)
        FROM platform.vehicle_feature_links l JOIN platform.vehicle_features f
          ON f.organization_id=l.organization_id AND f.id=l.feature_id
        WHERE l.organization_id=v.organization_id AND l.vehicle_id=v.id), '[]'::jsonb) AS equipment`;
  }

  private coverJoin() {
    return sql`JOIN platform.vehicle_verified_covers c ON c.organization_id=v.organization_id AND c.vehicle_id=v.id AND c.id=v.cover_id`;
  }

  private publicProjection(includeGallery = false) {
    return sql`${publicRoom},${includeGallery?sql`(SELECT jsonb_object_agg(key,value) FROM jsonb_each(room.payload) WHERE key IN ('manual','key','maintenance','condition','inspection','report','warranty','publicNote','photoGroups')) AS transparency,`:sql``} false AS demonstration, v.slug, v.category_key AS category, b.name AS brand, m.name AS model,
      v.version, v.manufacture_year AS "manufactureYear", v.model_year AS "modelYear", v.mileage, v.color,
      v.fuel, v.transmission, v.engine, v.body_type AS "bodyType", v.doors, v.displacement_cc AS "displacementCc",
      to_jsonb(v.price_cents) AS price, v.description, v.commercial_status AS status, v.featured,
      jsonb_build_object('id', c.id, 'src', c.src, 'alt', c.alt, 'width', c.width, 'height', c.height) AS cover,
      ${includeGallery ? sql`coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'src', image.src, 'alt', image.alt, 'width', image.width, 'height', image.height,
          'cover', p.id=v.cover_id, 'variants', formats.variants
        ) ORDER BY p.display_order)
        FROM platform.vehicle_photographs p
        JOIN platform.vehicle_verified_covers image
          ON image.organization_id=p.organization_id AND image.vehicle_id=p.vehicle_id AND image.id=p.id
        CROSS JOIN LATERAL (
          SELECT jsonb_object_agg(m.variant, jsonb_build_object(
            'src', '/public/automotive/vehicles/' || p.vehicle_id || '/photos/' || p.id || '/' ||
              m.variant || '?organization=' || p.organization_id,
            'width', m.width, 'height', m.height
          )) AS variants
          FROM platform.vehicle_photo_variants m
          WHERE m.organization_id=p.organization_id AND m.vehicle_id=p.vehicle_id AND m.photograph_id=p.id
          HAVING count(*)=3
        ) formats
        WHERE p.organization_id=v.organization_id AND p.vehicle_id=v.id
      ), jsonb_build_array(jsonb_build_object('src', c.src, 'alt', c.alt, 'width', c.width, 'height', c.height)))` : sql`jsonb_build_array(jsonb_build_object('id', c.id, 'src', c.src, 'alt', c.alt, 'width', c.width, 'height', c.height))`} AS images,
      ${includeGallery ? sql`coalesce((SELECT jsonb_agg(jsonb_build_object('type', CASE content_type WHEN 'post' THEN 'instagram-post' ELSE 'instagram-reel' END, 'url', url, 'title', title) ORDER BY display_order)
        FROM platform.vehicle_social_links WHERE organization_id=v.organization_id AND vehicle_id=v.id), '[]'::jsonb) AS "socialLinks",` : sql``}
      ${includeGallery ? sql`coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', vm.id, 'sourceType', vm.source_type, 'externalUrl', vm.external_url,
          'title', vm.title, 'description', vm.description, 'transcript', vm.transcript, 'posterAlt', vm.poster_alt,
          'posterUrl', CASE WHEN vm.poster_key IS NOT NULL THEN '/public/automotive/'||v.organization_id||'/videos/'||vm.id||'/poster' ELSE NULL END,
          'playbackUrl', CASE WHEN vm.source_type='upload' THEN '/public/automotive/'||v.organization_id||'/videos/'||vm.id||'/playback' ELSE NULL END
        ) ORDER BY vv.display_order)
        FROM platform.vehicle_videos vv JOIN platform.video_media vm
          ON vm.organization_id=vv.organization_id AND vm.id=vv.video_id
        WHERE vv.organization_id=v.organization_id AND vv.vehicle_id=v.id
          AND vm.state='ready' AND vm.published AND vm.publication_authorized
      ), '[]'::jsonb) AS videos,` : sql``}
      coalesce((SELECT jsonb_agg(f.name ORDER BY f.normalized_name) FROM platform.vehicle_feature_links l
        JOIN platform.vehicle_features f ON f.organization_id=l.organization_id AND f.id=l.feature_id
        WHERE l.organization_id=v.organization_id AND l.vehicle_id=v.id), '[]'::jsonb) AS features`;
  }
}
