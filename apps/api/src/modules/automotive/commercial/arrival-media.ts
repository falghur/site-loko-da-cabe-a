import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, StreamableFile, type OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";
import { ImageProcessing, MAX_IMAGE_BYTES } from "../../../core/media/image-processing.js";
import { LocalStorage } from "../../../core/storage/storage.js";

type Variant = "main" | "medium" | "thumb";
type ImageVariant = Awaited<ReturnType<ImageProcessing["process"]>>[number];
const variants: Variant[] = ["main","medium","thumb"];
const key = (id: string, variant: Variant) => `${id.replaceAll("-","")}-${variant}.webp`;

@Injectable()
export class UpcomingArrivalMedia implements OnModuleInit {
  private readonly root = process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media";
  private readonly storage = new LocalStorage(this.root);
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(ImageProcessing) private readonly images: ImageProcessing) {}
  private get db() { return this.database.connections.automotive.db; }
  async onModuleInit() { await this.storage.verifyRoot(); }

  async list(org: string, arrival: string, publicOnly = false) {
    const { rows } = await this.db.execute(sql`SELECT p.id,p.display_order AS "displayOrder",p.alt,main.width,main.height,
      jsonb_object_agg(v.variant,jsonb_build_object('src','/public/automotive/arrivals/'||p.organization_id||'/'||p.arrival_id||'/photos/'||p.id||'/'||v.variant,'width',v.width,'height',v.height)) AS variants
      FROM platform.upcoming_arrival_photos p JOIN platform.upcoming_arrival_photo_variants v
        ON v.organization_id=p.organization_id AND v.arrival_id=p.arrival_id AND v.photo_id=p.id
      JOIN platform.upcoming_arrival_photo_variants main ON main.organization_id=p.organization_id AND main.arrival_id=p.arrival_id
        AND main.photo_id=p.id AND main.variant='main'
      JOIN platform.upcoming_arrivals a ON a.organization_id=p.organization_id AND a.id=p.arrival_id
      WHERE p.organization_id=${org} AND p.arrival_id=${arrival} AND (${!publicOnly} OR (a.published AND NOT a.archived AND p.publication_authorized))
      GROUP BY p.id,p.organization_id,p.arrival_id,p.display_order,p.alt,main.width,main.height ORDER BY p.display_order,p.id`);
    return rows;
  }

  async image(org: string, arrival: string, photo: string, variant: Variant, publicOnly = false) {
    const { rows: [record] } = await this.db.execute<{ storageKey: string; byteSize: number }>(sql`SELECT v.storage_key AS "storageKey",v.byte_size AS "byteSize"
      FROM platform.upcoming_arrival_photo_variants v JOIN platform.upcoming_arrivals a
        ON a.organization_id=v.organization_id AND a.id=v.arrival_id
      JOIN platform.upcoming_arrival_photos p ON p.organization_id=v.organization_id AND p.arrival_id=v.arrival_id AND p.id=v.photo_id
      WHERE v.organization_id=${org} AND v.arrival_id=${arrival} AND v.photo_id=${photo} AND v.variant=${variant}
        AND (${!publicOnly} OR (a.published AND NOT a.archived AND p.publication_authorized))`);
    if (!record || !await this.storage.exists(record.storageKey) || await this.storage.size(record.storageKey) !== Number(record.byteSize)) throw new NotFoundException("Foto não encontrada.");
    return new StreamableFile(await this.storage.read(record.storageKey), { type: "image/webp", length: Number(record.byteSize) });
  }

  async upload(org: string, arrival: string, actor: string, alt: string, input: Buffer, authorized: boolean) {
    if (!authorized) throw new BadRequestException("Confirme que a foto tem autorização de publicação.");
    if (input.length > MAX_IMAGE_BYTES) throw new BadRequestException("A foto deve ter até 12 MiB.");
    const processed = await this.images.process(input);
    if (processed.length !== variants.length) throw new BadRequestException("Não foi possível preparar as versões da foto.");
    const id = randomUUID(), written: string[] = [];
    try {
      for (const variant of processed) {
        const name = variant.name as Variant, object = key(id, name); await this.storage.write(object, variant.data); written.push(object);
      }
      await this.db.transaction(async tx => {
        const { rows: [parent] } = await tx.execute(sql`SELECT converted_vehicle_id AS "convertedVehicleId" FROM platform.upcoming_arrivals
          WHERE organization_id=${org} AND id=${arrival} FOR UPDATE`);
        if (!parent) throw new NotFoundException("Chegada não encontrada.");
        if (parent.convertedVehicleId) throw new ConflictException("O anúncio convertido não aceita novas fotos; edite a galeria do veículo.");
        const { rows: [count] } = await tx.execute<{ count: number; next: number }>(sql`SELECT count(*)::int AS count,coalesce(max(display_order)+1,0)::int AS next
          FROM platform.upcoming_arrival_photos WHERE organization_id=${org} AND arrival_id=${arrival}`);
        if (count.count >= 20) throw new ConflictException("Limite de 20 fotos por anúncio atingido.");
        await tx.execute(sql`INSERT INTO platform.upcoming_arrival_photos (organization_id,arrival_id,id,display_order,alt,publication_authorized,created_by)
          VALUES (${org},${arrival},${id},${count.next},${alt},${authorized},${actor})`);
        for (const variant of processed) await tx.execute(sql`INSERT INTO platform.upcoming_arrival_photo_variants
          (organization_id,arrival_id,photo_id,variant,storage_key,width,height,byte_size)
          VALUES (${org},${arrival},${id},${variant.name},${key(id,variant.name as Variant)},${variant.width},${variant.height},${variant.data.length})`);
      });
      return this.list(org,arrival);
    } catch (error) {
      await Promise.allSettled(written.map(object=>this.storage.delete(object)));
      throw error;
    }
  }

  async reorder(org: string, arrival: string, ids: string[]) {
    await this.db.transaction(async tx=>{
      const { rows } = await tx.execute<{id:string}>(sql`SELECT id FROM platform.upcoming_arrival_photos WHERE organization_id=${org} AND arrival_id=${arrival} FOR UPDATE`);
      if (rows.length !== ids.length || new Set(ids).size !== ids.length || rows.some(({id})=>!ids.includes(id))) throw new ConflictException("A galeria mudou; atualize antes de reordenar.");
      for (const [index,id] of ids.entries()) await tx.execute(sql`UPDATE platform.upcoming_arrival_photos SET display_order=${index} WHERE organization_id=${org} AND arrival_id=${arrival} AND id=${id}`);
    });
    return this.list(org,arrival);
  }

  async updateAlt(org: string, arrival: string, photo: string, alt: string) {
    const { rows } = await this.db.execute(sql`UPDATE platform.upcoming_arrival_photos SET alt=${alt} WHERE organization_id=${org} AND arrival_id=${arrival} AND id=${photo} RETURNING id`);
    if (!rows.length) throw new NotFoundException("Foto não encontrada.");
    return this.list(org,arrival);
  }

  async remove(org: string, arrival: string, photo: string) {
    const stored = await this.db.transaction(async tx=>{
      const { rows: [parent] } = await tx.execute(sql`SELECT converted_vehicle_id FROM platform.upcoming_arrivals WHERE organization_id=${org} AND id=${arrival} FOR UPDATE`);
      if (!parent) throw new NotFoundException("Chegada não encontrada.");
      if (parent.converted_vehicle_id) throw new ConflictException("A foto também é usada pela galeria do veículo; remova-a nessa galeria.");
      const { rows } = await tx.execute<{storageKey:string}>(sql`DELETE FROM platform.upcoming_arrival_photo_variants WHERE organization_id=${org} AND arrival_id=${arrival} AND photo_id=${photo}
        RETURNING storage_key AS "storageKey"`);
      const { rows: deleted } = await tx.execute(sql`DELETE FROM platform.upcoming_arrival_photos WHERE organization_id=${org} AND arrival_id=${arrival} AND id=${photo} RETURNING id`);
      if (!deleted.length) throw new NotFoundException("Foto não encontrada."); return rows.map(row=>row.storageKey);
    });
    await Promise.allSettled(stored.map(object=>this.storage.delete(object)));
    return this.list(org,arrival);
  }

  async copyToVehicle(tx: Parameters<Parameters<DatabaseService["connections"]["automotive"]["db"]["transaction"]>[0]>[0], org: string, arrival: string, vehicle: string, actor: string) {
      const { rows: photos } = await tx.execute<{id:string;alt:string;displayOrder:number}>(sql`SELECT id,alt,display_order AS "displayOrder"
      FROM platform.upcoming_arrival_photos WHERE organization_id=${org} AND arrival_id=${arrival} AND publication_authorized ORDER BY display_order FOR UPDATE`);
    for (const photo of photos) {
      const { rows: photoVariants } = await tx.execute<{variant:string;storageKey:string;width:number;height:number;byteSize:number}>(sql`SELECT variant,storage_key AS "storageKey",width,height,byte_size AS "byteSize"
        FROM platform.upcoming_arrival_photo_variants WHERE organization_id=${org} AND arrival_id=${arrival} AND photo_id=${photo.id}`);
      if (photoVariants.length !== 3 || !photoVariants.some(variant=>variant.variant==="main")) throw new ConflictException("Uma foto do anúncio não está completa.");
      const main = photoVariants.find(variant=>variant.variant==="main")!;
      const src = `/public/automotive/vehicles/${vehicle}/photos/${photo.id}/main?organization=${org}`;
      await tx.execute(sql`INSERT INTO platform.vehicle_verified_covers (organization_id,vehicle_id,id,src,alt,width,height)
        VALUES (${org},${vehicle},${photo.id},${src},${photo.alt},${main.width},${main.height})`);
      await tx.execute(sql`INSERT INTO platform.vehicle_photographs (organization_id,vehicle_id,id,display_order,uploaded_by)
        VALUES (${org},${vehicle},${photo.id},${photo.displayOrder},${actor})`);
      for (const variant of photoVariants) await tx.execute(sql`INSERT INTO platform.vehicle_photo_variants
        (organization_id,vehicle_id,photograph_id,variant,storage_key,width,height,byte_size)
        VALUES (${org},${vehicle},${photo.id},${variant.variant},${variant.storageKey},${variant.width},${variant.height},${variant.byteSize})`);
    }
    if (photos.length) await tx.execute(sql`UPDATE platform.vehicles SET cover_id=${photos[0].id},revision=revision+1,updated_at=now()
      WHERE organization_id=${org} AND id=${vehicle}`);
  }
}
