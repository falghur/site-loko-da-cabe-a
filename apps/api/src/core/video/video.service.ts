import {
  BadRequestException, ConflictException, HttpException, Inject, Injectable, Logger, NotFoundException, StreamableFile,
} from "@nestjs/common";
import { sql } from "@platform/database";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, lstat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createReadStream, createWriteStream } from "node:fs";
import type { Readable } from "node:stream";
import { z } from "zod";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DatabaseService } from "../database/database.service.js";
import { ImageProcessing } from "../media/image-processing.js";
import { LocalStorage } from "../storage/storage.js";

export const videoBusiness = z.enum(["automotive", "martial-arts"]);
export const videoId = z.string().uuid();
export const videoMetadata = z.strictObject({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullable(),
  transcript: z.string().trim().max(10000).nullable(),
});
export const videoConsent = z.literal(true);
export const VIDEO_MAX_BYTES = 250 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 300;
export const VIDEO_MAX_STORAGE_BYTES = 10 * 1024 * 1024 * 1024;

export type VideoBusiness = z.infer<typeof videoBusiness>;
type VideoVariant = "poster" | "optimized" | "source";
type StoredVideo = {
  id: string; organizationId: string; sourceType: "upload" | "youtube" | "instagram"; visibility: "public" | "training_library"; externalUrl: string | null;
  title: string; description: string | null; transcript: string | null; posterAlt: string | null; state: string;
  category: string; galleryVisible: boolean; homepageVisible: boolean; featured: boolean; displayOrder: number;
  publicationAuthorized: boolean; published: boolean; durationSeconds: number | null; width: number | null;
  height: number | null; sourceBytes: string | number | null; outputBytes: string | number | null;
  failureMessage: string | null; revision: number; createdBy: string; updatedBy: string;
  createdAt: Date; updatedAt: Date; posterKey?: string | null; videoKey?: string | null; sourceKey?: string | null;
};
const videoColumns = (business: VideoBusiness) => sql`id,organization_id AS "organizationId",source_type AS "sourceType",
  ${business === "automotive" ? sql`'public'::text` : sql`visibility`} AS visibility,external_url AS "externalUrl",
  title,description,transcript,poster_alt AS "posterAlt",category,gallery_visible AS "galleryVisible",
  homepage_visible AS "homepageVisible",featured,display_order AS "displayOrder",state,publication_authorized AS "publicationAuthorized",
  published,duration_seconds AS "durationSeconds",width,height,source_bytes AS "sourceBytes",output_bytes AS "outputBytes",
  failure_message AS "failureMessage",revision,created_by AS "createdBy",updated_by AS "updatedBy",
  created_at AS "createdAt",updated_at AS "updatedAt"`;
const visibilityFilter = (business: VideoBusiness, visibility: "public" | "training_library" | "any" = "public") => {
  if (business === "automotive") return visibility === "training_library" ? sql`false` : sql`true`;
  return visibility === "any" ? sql`true` : sql`visibility=${visibility}`;
};
const objectKey = (id: string, variant: VideoVariant) => `${id.replaceAll("-", "")}-${variant === "source" ? "source" : variant === "optimized" ? "optimized" : "poster"}.${variant === "poster" ? "webp" : "mp4"}`;
const execute = promisify(execFile);

export function supportedExternalVideo(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new BadRequestException("Informe um link público válido do YouTube ou Instagram."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) {
    throw new BadRequestException("Use um link HTTPS público, sem credenciais ou fragmentos.");
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let sourceType: "youtube" | "instagram";
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
    sourceType = "youtube";
    const id = host === "youtu.be" ? url.pathname.split("/").filter(Boolean)[0]
      : url.pathname === "/watch" ? url.searchParams.get("v")
        : url.pathname.match(/^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) throw new BadRequestException("O link do YouTube não contém um vídeo ou Shorts válido.");
    return { sourceType, externalUrl: `https://www.youtube.com/watch?v=${id}`, embedUrl: `https://www.youtube-nocookie.com/embed/${id}` };
  }
  if (host === "instagram.com") {
    sourceType = "instagram";
    const match = url.pathname.match(/^\/(?:reel|p|tv)\/([A-Za-z0-9_-]{5,32})\/?$/);
    if (!match) throw new BadRequestException("Use o link de um Reel ou publicação pública do Instagram.");
    const kind = url.pathname.split("/")[1];
    return { sourceType, externalUrl: `https://www.instagram.com/${kind}/${match[1]}/`, embedUrl: null };
  }
  throw new BadRequestException("São aceitos somente links públicos do YouTube e Instagram.");
}

@Injectable()
export class VideoLibrary {
  private readonly logger = new Logger(VideoLibrary.name);
  private readonly root = process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media";
  private readonly stores: Record<VideoBusiness, LocalStorage> = {
    automotive: new LocalStorage(join(this.root, "automotive-videos")),
    "martial-arts": new LocalStorage(join(this.root, "martial-arts-videos")),
  };

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ImageProcessing) private readonly images: ImageProcessing) {}

  async onModuleInit() {
    await new LocalStorage(this.root).verifyRoot();
    for (const store of Object.values(this.stores)) {
      const folder = join(this.root, store === this.stores.automotive ? "automotive-videos" : "martial-arts-videos");
      await mkdir(folder, { mode: 0o700, recursive: true });
      await store.verifyRoot();
      await this.cleanupStaging(folder);
    }
    await this.cleanupRemovedFiles("automotive");
    await this.cleanupRemovedFiles("martial-arts");
    await this.cleanupOrphans("automotive");
    await this.cleanupOrphans("martial-arts");
  }

  private async cleanupStaging(folder: string) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !/^\.stage-[0-9a-f-]{36}$/.test(entry.name)) continue;
      const path = join(folder, entry.name), info = await lstat(path);
      if (info.isFile() && info.mtimeMs < cutoff) await unlink(path);
    }
  }

  private async cleanupOrphans(business: VideoBusiness) {
    const { rows } = await this.db(business).execute<{ key: string }>(sql`SELECT key FROM (
      SELECT source_key AS key FROM platform.video_media WHERE source_key IS NOT NULL
      UNION SELECT video_key FROM platform.video_media WHERE video_key IS NOT NULL
      UNION SELECT poster_key FROM platform.video_media WHERE poster_key IS NOT NULL
    ) media_keys`);
    const referenced = new Set(rows.map(({ key }) => key));
    const storage = this.storage(business), cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const key of await storage.listKeys()) {
      if (referenced.has(key)) continue;
      try {
        const info = await lstat(join(this.root, business === "automotive" ? "automotive-videos" : "martial-arts-videos", key));
        if (info.isFile() && info.mtimeMs < cutoff) await storage.delete(key);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.logger.warn(`Falha removendo mídia órfã antiga (${business}).`);
      }
    }
  }

  private async deleteUnreferencedFile(business: VideoBusiness, key: string) {
    const { rows } = await this.db(business).execute(sql`SELECT 1 FROM platform.video_media
      WHERE state <> 'removed' AND ${key} IN (source_key,video_key,poster_key) LIMIT 1`);
    if (!rows.length) await this.storage(business).delete(key);
  }

  // Tombstones retain keys so failed physical deletion can be retried after restart.
  async cleanupRemovedFiles(business: VideoBusiness) {
    const { rows } = await this.db(business).execute<{ key: string }>(sql`SELECT DISTINCT key FROM
      platform.video_media m CROSS JOIN LATERAL unnest(ARRAY[m.source_key,m.video_key,m.poster_key]) AS key
      WHERE m.state='removed' AND key IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM platform.video_media live WHERE live.state <> 'removed'
        AND key IN (live.source_key,live.video_key,live.poster_key))`);
    for (const { key } of rows) {
      try { await this.deleteUnreferencedFile(business, key); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.logger.warn("Limpeza de vídeo removido pendente; será repetida.");
      }
    }
  }

  private db(business: VideoBusiness) {
    return business === "automotive" ? this.database.connections.automotive.db : this.database.connections.martialArts.db;
  }

  private storage(business: VideoBusiness) { return this.stores[business]; }

  async list(business: VideoBusiness, organizationId: string, publicOnly = false,
    filters: { placement?: "gallery" | "homepage"; category?: string } = {}) {
    const { rows } = await this.db(business).execute<StoredVideo>(sql`
      SELECT ${videoColumns(business)} FROM platform.video_media
      WHERE organization_id=${organizationId} AND ${visibilityFilter(business)} AND state <> 'removed'
        AND (${!publicOnly} OR (state='ready' AND published AND publication_authorized))
        AND (${!publicOnly || filters.placement !== "gallery"} OR gallery_visible)
        AND (${!publicOnly || filters.placement !== "homepage"} OR (homepage_visible OR featured))
        AND (${!publicOnly || !filters.category} OR category=${filters.category ?? ""})
      ORDER BY CASE WHEN ${publicOnly} THEN featured ELSE false END DESC,
        CASE WHEN ${publicOnly} THEN display_order ELSE 0 END ASC,published DESC,created_at DESC,id DESC
    `);
    return rows.map((row) => this.view(row, business, publicOnly));
  }

  private view(row: StoredVideo, business: VideoBusiness, publicOnly = false) {
    let external: ReturnType<typeof supportedExternalVideo> | null = null;
    if (row.externalUrl) {
      try { external = supportedExternalVideo(row.externalUrl); }
      catch (error) {
        if (business !== "automotive") throw error;
        this.logger.warn("Link de vídeo Automotive existente omitido porque não corresponde aos provedores aceitos.");
      }
    }
    return {
      id: row.id, ...(publicOnly ? {} : { organizationId: row.organizationId }), sourceType: row.sourceType,
      externalUrl: external?.externalUrl ?? null, embedUrl: external?.embedUrl ?? null, title: row.title,
      description: row.description, transcript: row.transcript, posterAlt: row.posterAlt,
      category: row.category, galleryVisible: row.galleryVisible, homepageVisible: row.homepageVisible,
      featured: row.featured, displayOrder: row.displayOrder,
      state: row.state, publicationAuthorized: row.publicationAuthorized, published: row.published,
      durationSeconds: row.durationSeconds, width: row.width, height: row.height,
      sourceBytes: row.sourceBytes === null ? null : Number(row.sourceBytes),
      outputBytes: row.outputBytes === null ? null : Number(row.outputBytes),
      ...(publicOnly ? {} : { failureMessage: row.failureMessage, revision: row.revision, createdBy: row.createdBy,
        updatedBy: row.updatedBy, createdAt: row.createdAt, updatedAt: row.updatedAt }),
      posterUrl: row.posterAlt ? `/${publicOnly ? "public" : "admin"}/${business}/${row.organizationId}/videos/${row.id}/poster` : null,
      playbackUrl: row.sourceType === "upload" && row.state === "ready"
        ? `/${publicOnly ? "public" : "admin"}/${business}/${row.organizationId}/videos/${row.id}/playback` : null,
    };
  }

  async createExternal(business: VideoBusiness, organizationId: string, actor: string, url: string, metadata: z.infer<typeof videoMetadata>) {
    const external = supportedExternalVideo(url);
    const id = randomUUID();
    const visibilityColumn = business === "automotive" ? sql`` : sql`,visibility`;
    const visibilityValue = business === "automotive" ? sql`` : sql`,${"public"}`;
    const { rows: [row] } = await this.db(business).execute<StoredVideo>(sql`
      INSERT INTO platform.video_media (organization_id,id,source_type${visibilityColumn},external_url,title,description,transcript,state,created_by,updated_by)
      VALUES (${organizationId},${id},${external.sourceType}${visibilityValue},${external.externalUrl},${metadata.title},${metadata.description},${metadata.transcript},'ready',${actor},${actor})
      RETURNING ${videoColumns(business)}
    `);
    await this.event(business, organizationId, id, actor, "created", { sourceType: external.sourceType });
    return this.view(row, business);
  }

  async upload(business: VideoBusiness, organizationId: string, actor: string, file: Readable,
    metadata: z.infer<typeof videoMetadata>, authorized: boolean, replaceId?: string, expectedRevision?: number,
    visibility: "public" | "training_library" = "public") {
    if (business === "automotive" && visibility !== "public") throw new BadRequestException("Vídeos privados estão disponíveis somente no módulo de Artes Marciais.");
    const db = this.db(business);
    const storage = this.storage(business);
    const id = replaceId ?? randomUUID();
    const sourceId = randomUUID();
    const sourceKey = objectKey(sourceId, "source");
    let size: number;
    try { size = await storage.writeStream(sourceKey, file, VIDEO_MAX_BYTES); }
    catch (error) {
      await storage.delete(sourceKey).catch(() => undefined);
      if ((error as NodeJS.ErrnoException).code === "FILE_TOO_LARGE") throw new BadRequestException("O vídeo deve ter até 250 MiB.");
      throw error;
    }
    if (!size) {
      await storage.delete(sourceKey).catch(() => undefined);
      throw new BadRequestException("O arquivo enviado está vazio.");
    }
    let previous: { sourceKey: string | null; videoKey: string | null } | undefined;
    try {
      const row = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId + ":video-library"},140210))`);
        if (replaceId) {
          await tx.execute(sql`SELECT id FROM platform.video_processing_jobs WHERE organization_id=${organizationId} AND media_id=${replaceId} FOR UPDATE`);
          const { rows: existing } = await tx.execute<{ sourceKey: string | null; videoKey: string | null; revision: number }>(sql`
            SELECT source_key AS "sourceKey",video_key AS "videoKey",revision FROM platform.video_media
            WHERE organization_id=${organizationId} AND id=${replaceId} AND ${visibilityFilter(business, visibility)} AND state <> 'removed' FOR UPDATE
          `);
          if (!existing[0]) throw new NotFoundException("Vídeo não encontrado.");
          if (existing[0].revision !== expectedRevision) throw new ConflictException("O vídeo foi alterado. Atualize antes de substituir.");
          previous = existing[0];
          const { rows: usage } = await tx.execute<{ bytes: string }>(sql`SELECT
            COALESCE(sum(output_bytes),0)+COALESCE(sum(CASE WHEN source_key IS NOT NULL THEN source_bytes ELSE 0 END),0)::bigint AS bytes
            FROM platform.video_media WHERE organization_id=${organizationId} AND id<>${replaceId}`);
          if (Number(usage[0]?.bytes ?? 0) + size > VIDEO_MAX_STORAGE_BYTES) throw new ConflictException("A organização atingiu o limite de 10 GiB para vídeos.");
          const next = await tx.execute<StoredVideo>(sql`
            UPDATE platform.video_media SET source_type='upload',external_url=NULL,title=${metadata.title},description=${metadata.description},
              transcript=${metadata.transcript},source_key=${sourceKey},video_key=NULL,state='queued',published=false,
              publication_authorized=${authorized},source_bytes=${size},output_bytes=NULL,duration_seconds=NULL,width=NULL,height=NULL,
              failure_message=NULL,revision=revision+1,updated_by=${actor},updated_at=now()
            WHERE organization_id=${organizationId} AND id=${replaceId} AND revision=${expectedRevision} RETURNING ${videoColumns(business)}
          `);
          if (!next.rows[0]) throw new ConflictException("O vídeo foi alterado. Atualize antes de substituir.");
          await tx.execute(sql`INSERT INTO platform.video_processing_jobs (organization_id,media_id,state,attempts,available_at,locked_until,last_error)
            VALUES (${organizationId},${replaceId},'queued',0,now(),NULL,NULL)
          ON CONFLICT (organization_id,media_id) DO UPDATE SET state='queued',attempts=0,available_at=now(),locked_until=NULL,claim_token=NULL,last_error=NULL,updated_at=now()`);
          await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type,details)
            VALUES (${organizationId},${replaceId},${actor},'replaced',${JSON.stringify({ sourceBytes: size })}::jsonb)`);
          return next.rows[0];
        }
        const { rows: count } = await tx.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM platform.video_media WHERE organization_id=${organizationId} AND state <> 'removed'`);
        if (Number(count[0]?.count ?? 0) >= 100) throw new ConflictException("Limite de 100 vídeos por organização atingido.");
        const { rows: usage } = await tx.execute<{ bytes: string }>(sql`SELECT
          COALESCE(sum(output_bytes),0)+COALESCE(sum(CASE WHEN source_key IS NOT NULL THEN source_bytes ELSE 0 END),0)::bigint AS bytes
          FROM platform.video_media WHERE organization_id=${organizationId}`);
        if (Number(usage[0]?.bytes ?? 0) + size > VIDEO_MAX_STORAGE_BYTES) throw new ConflictException("A organização atingiu o limite de 10 GiB para vídeos.");
        const visibilityColumn = business === "automotive" ? sql`` : sql`,visibility`;
        const visibilityValue = business === "automotive" ? sql`` : sql`,${visibility}`;
        const { rows: [created] } = await tx.execute<StoredVideo>(sql`
          INSERT INTO platform.video_media (organization_id,id,source_type${visibilityColumn},title,description,transcript,source_key,state,
            publication_authorized,source_bytes,created_by,updated_by)
          VALUES (${organizationId},${id},'upload'${visibilityValue},${metadata.title},${metadata.description},${metadata.transcript},${sourceKey},'queued',${authorized},${size},${actor},${actor})
          RETURNING ${videoColumns(business)}
        `);
        await tx.execute(sql`INSERT INTO platform.video_processing_jobs (organization_id,media_id) VALUES (${organizationId},${id})`);
        await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type,details)
          VALUES (${organizationId},${id},${actor},'created',${JSON.stringify({ sourceBytes: size })}::jsonb)`);
        return created;
      });
      if (previous) await Promise.allSettled([previous.sourceKey, previous.videoKey].filter((key): key is string => Boolean(key)).map((key) => this.deleteUnreferencedFile(business, key)));
      return this.view(row, business);
    } catch (error) {
      await storage.delete(sourceKey).catch(() => undefined);
      throw error;
    }
  }

  async update(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number,
    input: Partial<z.infer<typeof videoMetadata>> & Partial<{ category: string; galleryVisible: boolean; homepageVisible: boolean; featured: boolean; displayOrder: number }>) {
    const categories: Record<VideoBusiness, readonly string[]> = {
      automotive: ["testimonials", "vehicles", "upcoming_arrivals", "institutional"],
      "martial-arts": ["testimonials", "krav_maga_bukan", "shen_zhen_tao", "events", "institutional"],
    };
    if (input.category && !categories[business].includes(input.category)) throw new BadRequestException("Categoria inválida para este módulo.");
    const db = this.db(business);
    const { rows } = await db.execute<StoredVideo>(sql`
      UPDATE platform.video_media SET
        title=COALESCE(${input.title ?? null},title),description=CASE WHEN ${input.description !== undefined} THEN ${input.description ?? null} ELSE description END,
        transcript=CASE WHEN ${input.transcript !== undefined} THEN ${input.transcript ?? null} ELSE transcript END,
        category=COALESCE(${input.category ?? null},category),
        gallery_visible=COALESCE(${input.galleryVisible ?? null},gallery_visible),
        homepage_visible=COALESCE(${input.homepageVisible ?? null},homepage_visible),
        featured=COALESCE(${input.featured ?? null},featured),
        display_order=COALESCE(${input.displayOrder ?? null},display_order),
        revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business)} AND revision=${revision} AND state <> 'removed'
      RETURNING ${videoColumns(business)}
    `);
    if (!rows[0]) throw new ConflictException("O vídeo foi alterado ou removido. Atualize a lista.");
    await this.event(business, organizationId, id, actor, "updated", { category: input.category, galleryVisible: input.galleryVisible,
      homepageVisible: input.homepageVisible, featured: input.featured, displayOrder: input.displayOrder });
    return this.view(rows[0], business);
  }

  async publish(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number, publish: boolean, authorized: boolean) {
    const { rows } = await this.db(business).execute<StoredVideo>(sql`
      UPDATE platform.video_media SET published=${publish},publication_authorized=CASE WHEN ${publish} THEN ${authorized} ELSE publication_authorized END,
        revision=revision+1,updated_by=${actor},updated_at=now()
      WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business)} AND revision=${revision} AND state='ready'
        AND (NOT ${publish} OR ${authorized})
      RETURNING ${videoColumns(business)}
    `);
    if (!rows[0]) throw new ConflictException("O vídeo precisa estar pronto, atualizado e com autorização de publicação confirmada.");
    await this.event(business, organizationId, id, actor, publish ? "published" : "unpublished", {});
    return this.view(rows[0], business);
  }

  async retry(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number) {
    const db = this.db(business);
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM platform.video_processing_jobs WHERE organization_id=${organizationId} AND media_id=${id} FOR UPDATE`);
      const { rows } = await tx.execute<{ sourceKey: string | null }>(sql`
        UPDATE platform.video_media SET state='queued',failure_message=NULL,published=false,revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business)} AND revision=${revision} AND state='failed'
        RETURNING source_key AS "sourceKey"
      `);
      if (!rows[0]?.sourceKey) throw new ConflictException("Somente um vídeo com falha pode ser reprocessado.");
      if (!(await this.storage(business).exists(rows[0].sourceKey))) throw new ConflictException("O arquivo original não está disponível para nova tentativa.");
      await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='queued',attempts=0,available_at=now(),locked_until=NULL,claim_token=NULL,last_error=NULL,updated_at=now()
        WHERE organization_id=${organizationId} AND media_id=${id}`);
      await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type) VALUES (${organizationId},${id},${actor},'retried')`);
    });
    return this.get(business, organizationId, id);
  }

  async retryTrainingVideo(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number) {
    const db = this.db(business);
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM platform.video_processing_jobs
        WHERE organization_id=${organizationId} AND media_id=${id} FOR UPDATE`);
      const { rows } = await tx.execute<{ sourceKey: string | null }>(sql`
        UPDATE platform.video_media SET state='queued',failure_message=NULL,published=false,revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business, "training_library")} AND revision=${revision} AND state='failed'
        RETURNING source_key AS "sourceKey"
      `);
      if (!rows[0]?.sourceKey) throw new ConflictException("Somente um vídeo privado com falha pode ser reprocessado.");
      if (!(await this.storage(business).exists(rows[0].sourceKey))) throw new ConflictException("O arquivo original não está disponível para nova tentativa.");
      await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='queued',attempts=0,available_at=now(),locked_until=NULL,claim_token=NULL,last_error=NULL,updated_at=now()
        WHERE organization_id=${organizationId} AND media_id=${id}`);
      await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type)
        VALUES (${organizationId},${id},${actor},'retried')`);
    });
    return this.getByVisibility(business, organizationId, id, false, "training_library");
  }

  async remove(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number) {
    await this.db(business).transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM platform.video_processing_jobs WHERE organization_id=${organizationId} AND media_id=${id} FOR UPDATE`);
      const { rows: existing } = await tx.execute<{ state: string }>(sql`SELECT state FROM platform.video_media
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business)} FOR UPDATE`);
      if (existing[0]?.state === 'removed') return;
      const { rows } = await tx.execute(sql`
        UPDATE platform.video_media SET state='removed',published=false,revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business)} AND revision=${revision} AND state <> 'removed' RETURNING id
      `);
      if (!rows.length) throw new ConflictException("O vídeo foi alterado ou removido. Atualize a lista.");
      await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='failed',locked_until=NULL,claim_token=NULL,last_error='Mídia removida',updated_at=now()
        WHERE organization_id=${organizationId} AND media_id=${id} AND state IN ('queued','running')`);
      await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type)
        VALUES (${organizationId},${id},${actor},'removed')`);
    });
    await this.cleanupRemovedFiles(business);
    return { id, removed: true };
  }

  async removeTrainingVideo(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number) {
    await this.db(business).transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM platform.video_processing_jobs
        WHERE organization_id=${organizationId} AND media_id=${id} FOR UPDATE`);
      const { rows: existing } = await tx.execute<{ state: string }>(sql`SELECT state FROM platform.video_media
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business, "training_library")} FOR UPDATE`);
      if (existing[0]?.state === 'removed') return;
      const { rows } = await tx.execute(sql`UPDATE platform.video_media SET state='removed',published=false,revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business, "training_library")} AND revision=${revision} AND state <> 'removed' RETURNING id`);
      if (!rows.length) throw new ConflictException("Vídeo privado alterado ou removido.");
      await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='failed',locked_until=NULL,claim_token=NULL,last_error='Mídia removida',updated_at=now()
        WHERE organization_id=${organizationId} AND media_id=${id} AND state IN ('queued','running')`);
      await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type)
        VALUES (${organizationId},${id},${actor},'removed')`);
    });
    await this.cleanupRemovedFiles(business);
    return { id, removed: true };
  }

  private async getByVisibility(business: VideoBusiness, organizationId: string, id: string, publicOnly: boolean,
    visibility: "public" | "training_library" | "any") {
    const { rows } = await this.db(business).execute<StoredVideo & { posterKey: string | null; videoKey: string | null; sourceKey: string | null }>(sql`
      SELECT ${videoColumns(business)},poster_key AS "posterKey",video_key AS "videoKey",source_key AS "sourceKey" FROM platform.video_media
      WHERE organization_id=${organizationId} AND id=${id}
        AND ${visibilityFilter(business, visibility)}
        AND state <> 'removed'
        AND (${!publicOnly} OR (state='ready' AND published AND publication_authorized))
    `);
    if (!rows[0]) throw new NotFoundException("Vídeo não encontrado.");
    return rows[0];
  }

  async get(business: VideoBusiness, organizationId: string, id: string, publicOnly = false) {
    return this.getByVisibility(business, organizationId, id, publicOnly, "public");
  }

  async setPoster(business: VideoBusiness, organizationId: string, id: string, actor: string, revision: number, alt: string, input: Buffer) {
    const variants = await this.images.process(input);
    const main = variants.find(({ name }) => name === "main");
    if (!main) throw new BadRequestException("A imagem de capa não pôde ser processada.");
    const db = this.db(business), storage = this.storage(business), key = objectKey(randomUUID(), "poster");
    const previous = await this.get(business, organizationId, id);
    await storage.write(key, main.data);
    let updated: StoredVideo;
    try {
      const { rows } = await db.execute<StoredVideo>(sql`
        UPDATE platform.video_media SET poster_key=${key},poster_alt=${alt},revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id} AND ${visibilityFilter(business)} AND revision=${revision} AND state <> 'removed' RETURNING ${videoColumns(business)}
      `);
      if (!rows[0]) throw new ConflictException("O vídeo foi alterado. Atualize antes de salvar a capa.");
      await this.event(business, organizationId, id, actor, "updated", { posterChanged: true });
      updated = rows[0];
    } catch (error) {
      await storage.delete(key).catch((failure) => this.logger.warn(`Falha limpando capa temporária: ${String(failure)}`));
      throw error;
    }
    const previousPosterKey = previous.posterKey;
    if (typeof previousPosterKey === "string") {
      try { await this.deleteUnreferencedFile(business, previousPosterKey); }
      catch (failure) { this.logger.warn(`Falha limpando capa substituída: ${String(failure)}`); }
    }
    return this.view(updated, business);
  }

  async poster(business: VideoBusiness, organizationId: string, id: string, publicOnly = false,
    visibility: "public" | "training_library" = "public") {
    const row = await this.getByVisibility(business, organizationId, id, publicOnly, visibility);
    const key = row.posterKey;
    if (!key || !await this.storage(business).exists(key)) throw new NotFoundException("Capa de vídeo indisponível.");
    return new StreamableFile(await this.storage(business).read(key), { type: "image/webp", length: await this.storage(business).size(key) });
  }

  async playback(business: VideoBusiness, organizationId: string, id: string, range: string | undefined, publicOnly = false,
    visibility: "public" | "training_library" = "public") {
    const row = await this.getByVisibility(business, organizationId, id, publicOnly, visibility);
    if (row.sourceType !== "upload" || !row.videoKey || !row.outputBytes) throw new ConflictException("O vídeo enviado ainda está sendo processado.");
    const size = Number(row.outputBytes);
    const selected = parseRange(range, size);
    const storage = this.storage(business);
    if (!await storage.exists(row.videoKey) || await storage.size(row.videoKey) !== size) throw new NotFoundException("Arquivo de vídeo indisponível.");
    const stream = selected ? await storage.readRange(row.videoKey, selected.start, selected.end) : await storage.read(row.videoKey);
    const headers: Record<string, string> = { "Accept-Ranges": "bytes", "Content-Type": "video/mp4", "Content-Length": String(selected ? selected.end - selected.start + 1 : size), "X-Content-Type-Options": "nosniff" };
    if (selected) headers["Content-Range"] = `bytes ${selected.start}-${selected.end}/${size}`;
    return { stream, size: selected ? selected.end - selected.start + 1 : size, status: selected ? 206 : 200, headers };
  }

  async vehicleVideos(organizationId: string, vehicleId: string) {
    const { rows } = await this.database.connections.automotive.db.execute<StoredVideo & { displayOrder: number }>(sql`
      SELECT ${videoColumns("automotive")},vv.display_order AS "displayOrder" FROM platform.vehicle_videos vv
      JOIN platform.video_media vm ON vm.organization_id=vv.organization_id AND vm.id=vv.video_id
      WHERE vv.organization_id=${organizationId} AND vv.vehicle_id=${vehicleId} AND vm.state <> 'removed'
      ORDER BY vv.display_order
    `);
    return rows.map((row) => ({ ...this.view(row, "automotive"), displayOrder: row.displayOrder }));
  }

  async attachVehicleVideo(organizationId: string, vehicleId: string, videoId: string, actor: string) {
    const db = this.database.connections.automotive.db;
    return db.transaction(async (tx) => {
      const { rows: vehicles } = await tx.execute(sql`SELECT 1 FROM platform.vehicles WHERE organization_id=${organizationId} AND id=${vehicleId} FOR UPDATE`);
      if (!vehicles.length) throw new NotFoundException("Veículo não encontrado.");
      const { rows: media } = await tx.execute(sql`SELECT source_type AS "sourceType",state FROM platform.video_media
        WHERE organization_id=${organizationId} AND id=${videoId} AND state <> 'removed' FOR UPDATE`);
      if (!media.length) throw new NotFoundException("Vídeo não encontrado.");
      const { rows: existing } = await tx.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM platform.vehicle_videos
        WHERE organization_id=${organizationId} AND vehicle_id=${vehicleId}`);
      if (Number(existing[0]?.count ?? 0) >= 10) throw new ConflictException("Cada veículo pode ter até 10 vídeos.");
      const { rows: order } = await tx.execute<{ next: number }>(sql`SELECT coalesce(max(display_order)+1,0)::int AS next FROM platform.vehicle_videos
        WHERE organization_id=${organizationId} AND vehicle_id=${vehicleId}`);
      await tx.execute(sql`INSERT INTO platform.vehicle_videos (organization_id,vehicle_id,video_id,display_order)
        VALUES (${organizationId},${vehicleId},${videoId},${order[0]?.next ?? 0}) ON CONFLICT DO NOTHING`);
      await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type,details)
        VALUES (${organizationId},${videoId},${actor},'updated',${JSON.stringify({ vehicleId, attached: true })}::jsonb)`);
      return this.vehicleVideos(organizationId, vehicleId);
    });
  }

  async reorderVehicleVideos(organizationId: string, vehicleId: string, actor: string, ids: string[]) {
    const db = this.database.connections.automotive.db;
    await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ videoId: string }>(sql`SELECT video_id AS "videoId" FROM platform.vehicle_videos
        WHERE organization_id=${organizationId} AND vehicle_id=${vehicleId} FOR UPDATE`);
      if (!rows.length || rows.length !== ids.length || new Set(ids).size !== ids.length || rows.some(({ videoId }) => !ids.includes(videoId))) {
        throw new ConflictException("A lista de vídeos mudou. Atualize antes de reordenar.");
      }
      for (const [index, id] of ids.entries()) await tx.execute(sql`UPDATE platform.vehicle_videos SET display_order=${index}
        WHERE organization_id=${organizationId} AND vehicle_id=${vehicleId} AND video_id=${id}`);
      for (const id of ids) await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type,details)
        VALUES (${organizationId},${id},${actor},'updated',${JSON.stringify({ vehicleId, displayOrder: ids.indexOf(id) })}::jsonb)`);
    });
    return this.vehicleVideos(organizationId, vehicleId);
  }

  async detachVehicleVideo(organizationId: string, vehicleId: string, videoId: string, actor: string) {
    const db = this.database.connections.automotive.db;
    const { rows } = await db.execute(sql`DELETE FROM platform.vehicle_videos WHERE organization_id=${organizationId} AND vehicle_id=${vehicleId} AND video_id=${videoId} RETURNING video_id`);
    if (!rows.length) throw new NotFoundException("Vídeo não associado ao veículo.");
    await this.event("automotive", organizationId, videoId, actor, "updated", { vehicleId, attached: false });
    return this.vehicleVideos(organizationId, vehicleId);
  }

  async testimonials(organizationId: string, publicOnly = false) {
    const { rows } = await this.database.connections.automotive.db.execute(sql`
      SELECT t.id,t.video_id AS "videoId",t.title,t.display_name AS "displayName",t.description,t.display_order AS "displayOrder",
        t.featured,t.publication_authorized AS "publicationAuthorized",t.published,t.revision,
        v.source_type AS "sourceType",v.external_url AS "externalUrl",v.poster_alt AS "posterAlt",v.poster_key AS "posterKey",
        v.video_key AS "videoKey",v.state AS "videoState",v.duration_seconds AS "durationSeconds",v.transcript
      FROM platform.automotive_testimonials t JOIN platform.video_media v ON v.organization_id=t.organization_id AND v.id=t.video_id
      WHERE t.organization_id=${organizationId} AND v.state <> 'removed'
        AND (${!publicOnly} OR (t.published AND t.publication_authorized AND v.state='ready' AND v.published AND v.publication_authorized))
      ORDER BY t.display_order,t.id
    `);
    return rows.map((row) => ({ id: row.id, videoId: row.videoId, title: row.title, displayName: row.displayName,
      description: row.description, displayOrder: row.displayOrder, featured: row.featured, published: row.published,
      publicationAuthorized: publicOnly ? undefined : row.publicationAuthorized, revision: publicOnly ? undefined : row.revision,
      sourceType: row.sourceType, externalUrl: row.externalUrl, posterAlt: row.posterAlt, durationSeconds: row.durationSeconds,
      transcript: row.transcript, posterUrl: row.posterKey ? `/public/automotive/${organizationId}/videos/${row.videoId}/poster` : null,
      playbackUrl: row.sourceType === "upload" && row.videoState === "ready" ? `/public/automotive/${organizationId}/videos/${row.videoId}/playback` : null }));
  }

  async createTestimonial(organizationId: string, actor: string, input: { videoId: string; title: string; displayName: string | null; description: string | null }) {
    const db = this.database.connections.automotive.db;
    return db.transaction(async (tx) => {
      const { rows: video } = await tx.execute(sql`SELECT id FROM platform.video_media WHERE organization_id=${organizationId} AND id=${input.videoId} AND state <> 'removed' FOR SHARE`);
      if (!video.length) throw new NotFoundException("Vídeo não encontrado.");
      const { rows: order } = await tx.execute<{ next: number }>(sql`SELECT coalesce(max(display_order)+1,0)::int AS next FROM platform.automotive_testimonials WHERE organization_id=${organizationId}`);
      const { rows: [row] } = await tx.execute(sql`INSERT INTO platform.automotive_testimonials (organization_id,video_id,title,display_name,description,display_order,created_by,updated_by)
        VALUES (${organizationId},${input.videoId},${input.title},${input.displayName},${input.description},${order[0]?.next ?? 0},${actor},${actor})
        RETURNING id,video_id AS "videoId",title,display_name AS "displayName",description,display_order AS "displayOrder",featured,published,publication_authorized AS "publicationAuthorized",revision`);
      return row;
    });
  }

  async changeTestimonial(organizationId: string, id: string, actor: string, input: { revision: number; videoId?: string; title?: string; displayName?: string | null; description?: string | null;
    published?: boolean; authorized?: boolean; featured?: boolean }) {
    const { rows } = await this.database.connections.automotive.db.execute(sql`UPDATE platform.automotive_testimonials t SET
      video_id=coalesce(${input.videoId ?? null},video_id),title=coalesce(${input.title ?? null},title),
      display_name=CASE WHEN ${input.displayName !== undefined} THEN ${input.displayName ?? null} ELSE display_name END,
      description=CASE WHEN ${input.description !== undefined} THEN ${input.description ?? null} ELSE description END,
      featured=coalesce(${input.featured ?? null},featured),published=coalesce(${input.published ?? null},published),
      publication_authorized=CASE WHEN ${input.published === true} THEN (${input.authorized === true} OR publication_authorized) ELSE publication_authorized END,
      revision=revision+1,updated_by=${actor},updated_at=now()
      WHERE organization_id=${organizationId} AND id=${id} AND revision=${input.revision}
        AND (NOT coalesce(${input.published ?? false},published) OR ${input.authorized === true} OR publication_authorized)
        AND (NOT coalesce(${input.published ?? false},published) OR EXISTS (SELECT 1 FROM platform.video_media v WHERE v.organization_id=t.organization_id
          AND v.id=coalesce(${input.videoId ?? null},t.video_id) AND v.state='ready' AND v.published AND v.publication_authorized))
      RETURNING id,video_id AS "videoId",title,display_name AS "displayName",description,display_order AS "displayOrder",featured,published,publication_authorized AS "publicationAuthorized",revision`);
    if (!rows[0]) throw new ConflictException("O depoimento mudou, o vídeo não está pronto ou falta autorização de publicação.");
    await this.event("automotive", organizationId, String(rows[0].videoId), actor, rows[0].published ? "published" : "updated", { testimonialId: id });
    return rows[0];
  }

  async reorderTestimonials(organizationId: string, actor: string, ids: string[]) {
    const db = this.database.connections.automotive.db;
    await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ id: string }>(sql`SELECT id FROM platform.automotive_testimonials WHERE organization_id=${organizationId} FOR UPDATE`);
      if (rows.length !== ids.length || new Set(ids).size !== ids.length || rows.some(({ id }) => !ids.includes(id))) throw new ConflictException("A lista de depoimentos mudou; atualize a página.");
      for (const [index, id] of ids.entries()) await tx.execute(sql`UPDATE platform.automotive_testimonials SET display_order=${index},revision=revision+1,updated_by=${actor},updated_at=now()
        WHERE organization_id=${organizationId} AND id=${id}`);
    });
    return this.testimonials(organizationId);
  }

  async removeTestimonial(organizationId: string, id: string, revision: number) {
    const { rows } = await this.database.connections.automotive.db.execute(sql`DELETE FROM platform.automotive_testimonials WHERE organization_id=${organizationId} AND id=${id} AND revision=${revision} RETURNING id`);
    if (!rows.length) throw new ConflictException("O depoimento mudou ou já foi removido.");
    return { id, removed: true };
  }

  async processClaim(business: VideoBusiness) {
    const db = this.db(business);
    return db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ organizationId: string; mediaId: string; attempts: number }>(sql`
        SELECT j.organization_id AS "organizationId",j.media_id AS "mediaId",j.attempts
        FROM platform.video_processing_jobs j
        JOIN platform.video_media m ON m.organization_id=j.organization_id AND m.id=j.media_id
        WHERE m.state IN ('queued','processing') AND ((j.state='queued' AND j.available_at<=now()) OR (j.state='running' AND j.locked_until<now()))
        ORDER BY j.available_at,j.created_at LIMIT 1 FOR UPDATE OF j SKIP LOCKED
      `);
      const row = rows[0];
      if (!row) return null;
      if (row.attempts >= 5) {
        await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='failed',last_error='Limite de tentativas atingido',locked_until=NULL,claim_token=NULL,updated_at=now()
          WHERE organization_id=${row.organizationId} AND media_id=${row.mediaId}`);
        await tx.execute(sql`UPDATE platform.video_media SET state='failed',published=false,failure_message='Processamento interrompido; limite de tentativas atingido',updated_at=now()
          WHERE organization_id=${row.organizationId} AND id=${row.mediaId}`);
        return null;
      }
      const claimToken = randomUUID();
      const { rows: claimed } = await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='running',attempts=attempts+1,claim_token=${claimToken},locked_until=now()+interval '20 minutes',updated_at=now()
        WHERE organization_id=${row.organizationId} AND media_id=${row.mediaId} RETURNING id`);
      await tx.execute(sql`UPDATE platform.video_media SET state='processing',failure_message=NULL,updated_at=now()
        WHERE organization_id=${row.organizationId} AND id=${row.mediaId} AND state IN ('queued','processing')`);
      return claimed.length ? { ...row, attempts: Number(row.attempts) + 1, claimToken } : null;
    });
  }

  async completeJob(business: VideoBusiness, job: { organizationId: string; mediaId: string; claimToken: string }, data: { videoKey: string; posterKey: string | null; duration: number; width: number; height: number; outputBytes: number }) {
    const sourceKey = await this.db(business).transaction(async (tx) => {
      const { rows: lease } = await tx.execute(sql`SELECT 1 FROM platform.video_processing_jobs WHERE organization_id=${job.organizationId}
        AND media_id=${job.mediaId} AND state='running' AND claim_token=${job.claimToken} FOR UPDATE`);
      if (!lease.length) throw new ConflictException("Esta tentativa de processamento não está mais ativa.");
      const { rows } = await tx.execute<{ posterKey: string | null; sourceKey: string | null }>(sql`SELECT poster_key AS "posterKey",source_key AS "sourceKey" FROM platform.video_media
        WHERE organization_id=${job.organizationId} AND id=${job.mediaId} AND state='processing' FOR UPDATE`);
      if (!rows[0]) throw new ConflictException("O vídeo não está mais em processamento.");
      await tx.execute(sql`UPDATE platform.video_media SET video_key=${data.videoKey},poster_key=COALESCE(poster_key,${data.posterKey}),
        poster_alt=CASE WHEN COALESCE(poster_key,${data.posterKey}) IS NOT NULL THEN COALESCE(poster_alt,'Prévia do vídeo: '||title) ELSE NULL END,source_key=NULL,
        duration_seconds=${data.duration},width=${data.width},height=${data.height},output_bytes=${data.outputBytes},state='ready',failure_message=NULL,updated_at=now()
        WHERE organization_id=${job.organizationId} AND id=${job.mediaId}`);
      await tx.execute(sql`UPDATE platform.video_processing_jobs SET state='complete',locked_until=NULL,claim_token=NULL,last_error=NULL,updated_at=now()
        WHERE organization_id=${job.organizationId} AND media_id=${job.mediaId} AND claim_token=${job.claimToken}`);
      await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,event_type,details)
        VALUES (${job.organizationId},${job.mediaId},'processed',${JSON.stringify({ durationSeconds: data.duration, width: data.width, height: data.height, outputBytes: data.outputBytes })}::jsonb)`);
      if (rows[0].posterKey && data.posterKey) await this.storage(business).delete(data.posterKey).catch(() => undefined);
      return rows[0].sourceKey;
    });
    if (sourceKey) await this.deleteUnreferencedFile(business, sourceKey).catch((error) => this.logger.warn(`Falha ao limpar vídeo fonte processado: ${String(error)}`));
  }

  async processJob(business: VideoBusiness, job: { organizationId: string; mediaId: string; attempts: number; claimToken: string }) {
    const storage = this.storage(business), folder = await mkdtemp(join(tmpdir(), "platform-video-"));
    const input = join(folder, "source.mp4"), output = join(folder, "optimized.mp4"), poster = join(folder, "poster.jpg");
    const videoKey = objectKey(randomUUID(), "optimized"), posterKey = objectKey(randomUUID(), "poster");
    let storedVideo = false, storedPoster = false;
    try {
      const record = await this.getByVisibility(business, job.organizationId, job.mediaId, false, "any");
      if (!record.sourceKey) throw new Error("O arquivo fonte não está disponível.");
      await pipeline(await storage.read(record.sourceKey), createWriteStream(input, { flags: "wx", mode: 0o600 }));
      let probe: { format?: { format_name?: string; duration?: string }; streams?: Array<{ codec_type?: string; width?: number; height?: number }> };
      try {
        const { stdout } = await execute("ffprobe", ["-protocol_whitelist", "file,pipe", "-v", "error", "-show_format", "-show_streams", "-of", "json", input],
          { encoding: "utf8", timeout: 30_000, maxBuffer: 1_048_576 });
        probe = JSON.parse(stdout) as typeof probe;
      } catch { throw new Error("O arquivo não é um MP4 válido ou está corrompido."); }
      const duration = Number(probe.format?.duration);
      const format = probe.format?.format_name?.split(",") ?? [];
      const stream = probe.streams?.find((entry) => entry.codec_type === "video");
      if (!format.includes("mp4") || !Number.isFinite(duration) || duration <= 0 || !stream?.width || !stream.height) {
        throw new Error("O arquivo enviado não contém vídeo MP4 válido.");
      }
      if (duration > VIDEO_MAX_SECONDS) throw new Error("O vídeo pode ter no máximo 5 minutos.");
      await execute("ffmpeg", ["-protocol_whitelist", "file,pipe", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", input,
        "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1",
        "-vf", "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-maxrate", "6M", "-bufsize", "12M", "-threads", "2",
        "-movflags", "+faststart", "-f", "mp4", output], { encoding: "utf8", timeout: 15 * 60_000, maxBuffer: 1_048_576 });
      const optimized = await stat(output);
      if (!optimized.isFile() || !optimized.size || optimized.size > VIDEO_MAX_BYTES) throw new Error("O vídeo otimizado excedeu 250 MiB.");
      let posterData: Buffer | null = null;
      try {
        await execute("ffmpeg", ["-protocol_whitelist", "file,pipe", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", output,
          "-frames:v", "1", "-update", "1", "-q:v", "3", poster], { encoding: "utf8", timeout: 30_000, maxBuffer: 262_144 });
        posterData = (await this.images.process(await readFile(poster))).find(({ name }) => name === "main")?.data ?? null;
      } catch { /* Poster generation is best effort; the accessible playback controls remain available. */ }
      await storage.writeStream(videoKey, createReadStream(output), VIDEO_MAX_BYTES);
      storedVideo = true;
      if (posterData) { await storage.write(posterKey, posterData); storedPoster = true; }
      const outputProbe = await execute("ffprobe", ["-protocol_whitelist", "file,pipe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", output],
        { encoding: "utf8", timeout: 30_000, maxBuffer: 262_144 });
      const dimensions = JSON.parse(outputProbe.stdout) as { streams?: Array<{ width?: number; height?: number }> };
      const video = dimensions.streams?.[0];
      if (!video?.width || !video.height) throw new Error("Não foi possível verificar as dimensões do vídeo convertido.");
      await this.completeJob(business, job, { videoKey, posterKey: storedPoster ? posterKey : null,
        duration: Math.ceil(duration), width: video.width, height: video.height, outputBytes: optimized.size });
      storedVideo = false; storedPoster = false;
    } catch (error) {
      if (storedVideo || storedPoster) {
        const current = await this.getByVisibility(business, job.organizationId, job.mediaId, false, "any").catch(() => null);
        if (current?.videoKey !== videoKey) {
          const cleanup = await Promise.allSettled([...(storedVideo ? [videoKey] : []), ...(storedPoster ? [posterKey] : [])].map((key) => storage.delete(key)));
          if (cleanup.some(({ status }) => status === "rejected")) this.logger.warn("Falha limpando vídeo de processamento sem referência.");
        }
      }
      const message = error instanceof Error && ["O arquivo não é um MP4 válido ou está corrompido.", "O arquivo enviado não contém vídeo MP4 válido.",
        "O vídeo pode ter no máximo 5 minutos.", "O vídeo otimizado excedeu 250 MiB.", "Não foi possível verificar as dimensões do vídeo convertido."].includes(error.message)
        ? error.message : "Falha temporária ao converter o vídeo. Tente processar novamente.";
      await this.failJob(business, job, message, job.attempts >= 5);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  async failJob(business: VideoBusiness, job: { organizationId: string; mediaId: string; claimToken: string }, message: string, finalAttempt: boolean) {
    const db = this.db(business);
    await db.transaction(async (tx) => {
      const { rows: lease } = await tx.execute(sql`UPDATE platform.video_processing_jobs SET state=${finalAttempt ? "failed" : "queued"},available_at=now()+interval '10 seconds',locked_until=NULL,claim_token=NULL,last_error=${message.slice(0,500)},updated_at=now()
        WHERE organization_id=${job.organizationId} AND media_id=${job.mediaId} AND claim_token=${job.claimToken} RETURNING id`);
      if (!lease.length) return;
      await tx.execute(sql`UPDATE platform.video_media SET state=${finalAttempt ? "failed" : "queued"},published=false,failure_message=${message.slice(0,500)},updated_at=now()
        WHERE organization_id=${job.organizationId} AND id=${job.mediaId} AND state IN ('queued','processing')`);
      if (finalAttempt) await tx.execute(sql`INSERT INTO platform.video_events (organization_id,media_id,event_type,details)
        VALUES (${job.organizationId},${job.mediaId},'processing_failed',${JSON.stringify({ message: message.slice(0,300) })}::jsonb)`);
    });
  }

  private async event(business: VideoBusiness, organizationId: string, id: string, actor: string, event: string, details: object) {
    await this.db(business).execute(sql`INSERT INTO platform.video_events (organization_id,media_id,actor_id,event_type,details)
      VALUES (${organizationId},${id},${actor},${event},${JSON.stringify(details)}::jsonb)`);
  }
}

export class VideoRangeException extends HttpException {
  constructor(readonly size: number, message: string) { super(message, 416); }
}

function parseRange(raw: string | undefined, size: number) {
  if (!raw) return null;
  const match = raw.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) throw new VideoRangeException(size, "Intervalo de bytes inválido.");
  let start: number, end: number;
  if (!match[1]) { const suffix = Number(match[2]); start = Math.max(0, size - suffix); end = size - 1; }
  else { start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1; }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size || end < 0) {
    throw new VideoRangeException(size, "Intervalo de bytes fora do arquivo.");
  }
  return { start, end: Math.min(end, size - 1) };
}
