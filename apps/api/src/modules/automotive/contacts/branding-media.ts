import { ConflictException, Inject, Injectable, Logger, NotFoundException, StreamableFile } from "@nestjs/common";
import { sql } from "@platform/database";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { ImageProcessing } from "../../../core/media/image-processing.js";
import { LocalStorage } from "../../../core/storage/storage.js";

export const brandingSlot = z.enum(["logo", "hero", "institutional"]);
export type BrandingSlot = z.infer<typeof brandingSlot>;
export const brandingVariant = z.enum(["main", "medium", "thumb"]);
type Variant = z.infer<typeof brandingVariant>;
type Stored = { id: string; revision: number; sizes: Record<Variant, number> };
const variants = brandingVariant.options;
const key = (id: string, variant: Variant) => id.replaceAll("-", "") + "-" + variant + ".webp";

@Injectable()
export class AutomotiveBrandingMedia {
  private readonly root = process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media";
  private readonly folder = join(this.root, "automotive-branding");
  private readonly storage = new LocalStorage(this.folder);
  private readonly logger = new Logger(AutomotiveBrandingMedia.name);

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ImageProcessing) private readonly processing: ImageProcessing) {}
  private get db() { return this.database.connections.automotive.db; }

  async list(org: string) {
    const { rows } = await this.db.execute(sql`
      SELECT id,slot,alt,width,height,revision FROM platform.automotive_branding_media
      WHERE organization_id=${org} ORDER BY slot
    `);
    return rows;
  }

  async image(org: string, id: string, variant: Variant) {
    const { rows: [record] } = await this.db.execute<Stored>(sql`
      SELECT id,revision,sizes FROM platform.automotive_branding_media WHERE organization_id=${org} AND id=${id}
    `);
    if (!record) throw new NotFoundException("Imagem não encontrada.");
    const object = key(record.id, variant);
    if (!(await this.storage.exists(object)) || await this.storage.size(object) !== record.sizes[variant]) {
      throw new NotFoundException("Imagem não encontrada.");
    }
    return new StreamableFile(await this.storage.read(object), { type: "image/webp", length: record.sizes[variant] });
  }

  async publish(org: string, slot: BrandingSlot, actor: string, revision: number, expectedId: string | undefined, alt: string, input: Buffer) {
    await new LocalStorage(this.root).verifyRoot();
    await mkdir(this.folder, { mode: 0o700, recursive: true });
    const images = await this.processing.process(input);
    const sizes = Object.fromEntries(images.map(image => [image.name, image.data.length]));
    const main = images.find(image => image.name === "main");
    if (!main) throw new Error("Imagem principal indisponível.");
    const id = randomUUID();
    const written: string[] = [];
    let readyToCommit = false;
    let previous: Stored | undefined;
    try {
      for (const image of images) {
        const object = key(id, image.name);
        await this.storage.write(object, image.data);
        written.push(object);
      }
      await this.db.transaction(async tx => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org + ":" + slot}, 140101))`);
        const { rows } = await tx.execute<Stored>(sql`
          SELECT id,revision,sizes FROM platform.automotive_branding_media WHERE organization_id=${org} AND slot=${slot}
        `);
        previous = rows[0];
        if ((previous?.revision ?? 0) !== revision || previous?.id !== expectedId) throw new ConflictException("A imagem foi alterada. Atualize antes de publicar.");
        await tx.execute(sql`
          INSERT INTO platform.automotive_branding_media (organization_id,slot,id,alt,width,height,sizes,revision,updated_by)
          VALUES (${org},${slot},${id},${alt},${main.width},${main.height},${JSON.stringify(sizes)}::jsonb,${revision + 1},${actor})
          ON CONFLICT (organization_id,slot) DO UPDATE SET id=excluded.id,alt=excluded.alt,width=excluded.width,
            height=excluded.height,sizes=excluded.sizes,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now()
        `);
        readyToCommit = true;
      });
    } catch (error) {
      if (readyToCommit) this.logger.warn("Resultado da publicação de imagem indeterminado.");
      else await this.clean(written);
      throw error;
    }
    if (previous) await this.clean(variants.map(variant => key(previous!.id, variant)));
    return this.list(org);
  }

  async remove(org: string, slot: BrandingSlot, id: string, revision: number) {
    await this.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org + ":" + slot}, 140101))`);
      const { rows } = await tx.execute(sql`
        DELETE FROM platform.automotive_branding_media
        WHERE organization_id=${org} AND slot=${slot} AND id=${id} AND revision=${revision} RETURNING id
      `);
      if (!rows.length) throw new ConflictException("A imagem foi alterada. Atualize antes de remover.");
    });
    await this.clean(variants.map(variant => key(id, variant)));
    return this.list(org);
  }

  private async clean(objects: string[]) {
    const results = await Promise.allSettled(objects.map(object => this.storage.delete(object)));
    if (results.some(result => result.status === "rejected")) this.logger.warn("Falha ao limpar um objeto de marca sem publicação.");
  }
}
