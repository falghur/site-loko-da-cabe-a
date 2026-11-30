import { randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { ConflictException, Inject, Injectable, Logger, NotFoundException, StreamableFile, type OnModuleInit } from "@nestjs/common";
import { ImageProcessing } from "../../../core/media/image-processing.js";
import { LocalStorage } from "../../../core/storage/storage.js";
import { VehicleMediaRepository, type MediaTransaction } from "./repository.js";

export type GalleryChange =
  | { operation: "reorder"; ids: string[] }
  | { operation: "alt"; photo: string; alt: string }
  | { operation: "cover"; photo: string }
  | { operation: "remove"; photo: string; replacement?: string };

@Injectable()
export class VehicleMedia implements OnModuleInit {
  private readonly logger = new Logger(VehicleMedia.name);
  private readonly storage = new LocalStorage(process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media");

  constructor(
    @Inject(VehicleMediaRepository) private readonly repository: VehicleMediaRepository,
    @Inject(ImageProcessing) private readonly processing: ImageProcessing,
  ) {}

  async onModuleInit() {
    await this.storage.verifyRoot();
  }

  async image(org: string, vehicle: string, photo: string, variant: string, isPublic: boolean) {
    const { storage_key: key, byte_size: size } = await this.repository.variant(org, vehicle, photo, variant, isPublic);
    if (!(await this.storage.exists(key)) || await this.storage.size(key) !== size) {
      throw new NotFoundException("Foto não encontrada.");
    }
    return new StreamableFile(await this.storage.read(key), { type: "image/webp", length: size });
  }

  async verifyCover(tx: MediaTransaction, org: string, vehicle: string, photo: string) {
    const objects = await this.repository.objects(tx, org, vehicle, photo);
    if (objects.length !== 3) throw new ConflictException("A foto de capa precisa das três variantes verificadas.");
    for (const { storage_key: key, byte_size: size } of objects) {
      if (!(await this.storage.exists(key)) || await this.storage.size(key) !== size) {
        throw new ConflictException("Há arquivos ausentes ou inválidos na foto de capa.");
      }
    }
  }

  async change(org: string, vehicle: string, actor: string, revision: number, change: GalleryChange) {
    const removed = await this.repository.transaction(async (tx) => {
      const current = await this.repository.lockVehicle(tx, org, vehicle, revision);
      const ids = new Set(await this.repository.photos(tx, org, vehicle));
      let cover = current.cover_id;
      if (change.operation === "reorder") {
        if (change.ids.length !== ids.size || new Set(change.ids).size !== ids.size ||
            change.ids.some((id) => !ids.has(id))) {
          throw new ConflictException("Informe todas as fotos do veículo uma única vez.");
        }
        await this.repository.reorder(tx, org, vehicle, change.ids);
      } else {
        if (!ids.has(change.photo)) throw new NotFoundException("Foto não encontrada.");
        if (change.operation === "alt") {
          await this.repository.editAlt(tx, org, vehicle, change.photo, change.alt);
        } else if (change.operation === "cover") {
          await this.verifyCover(tx, org, vehicle, change.photo);
          cover = change.photo;
        } else {
          if (change.replacement && (cover !== change.photo || change.replacement === change.photo ||
              !ids.has(change.replacement))) throw new ConflictException("Selecione outra foto do veículo para a capa.");
          if (cover === change.photo) {
            if (change.replacement) {
              await this.verifyCover(tx, org, vehicle, change.replacement);
            } else if (current.publication_status === "published") {
              throw new ConflictException("Troque a capa ou oculte o veículo antes de remover a foto.");
            }
            cover = change.replacement ?? null;
          }
          const objects = await this.repository.objects(tx, org, vehicle, change.photo);
          await this.repository.revise(tx, org, vehicle, cover);
          await this.repository.remove(tx, org, vehicle, change.photo);
          await this.repository.audit(tx, org, vehicle, actor, "Foto removida.");
          return objects;
        }
      }
      await this.repository.revise(tx, org, vehicle, cover);
      const reason = { reorder: "Fotos reordenadas.", alt: "Texto alternativo atualizado.", cover: "Capa alterada." };
      await this.repository.audit(tx, org, vehicle, actor, reason[change.operation]);
      return [];
    });
    const keys = removed.map(({ storage_key }) => storage_key);
    const { rows: retained } = keys.length ? await this.repository.transaction(async tx => tx.execute<{ storage_key: string }>(sql`
      SELECT storage_key FROM platform.upcoming_arrival_photo_variants WHERE storage_key IN (${sql.join(keys.map(key => sql`${key}`), sql`, `)})
    `)) : { rows: [] };
    const stillUsed = new Set(retained.map(({ storage_key }) => storage_key));
    const cleanup = await Promise.allSettled(keys.filter(key => !stillUsed.has(key)).map(key => this.storage.delete(key)));
    if (cleanup.some((result) => result.status === "rejected")) {
      this.logger.warn("Falha ao remover arquivo de mídia. Execute a reconciliação.");
    }
    return this.repository.list(org, vehicle);
  }

  async upload(org: string, vehicle: string, actor: string, revision: number, alt: string, input: Buffer) {
    const photo = randomUUID();
    const prefix = photo.replaceAll("-", "");
    const variants = (await this.processing.process(input)).map((variant) => ({
      ...variant,
      key: `${prefix}-${variant.name}.webp`,
    }));
    const written: string[] = [];
    let readyToCommit = false;
    try {
      for (const variant of variants) {
        await this.storage.write(variant.key, variant.data);
        written.push(variant.key);
      }
      await this.repository.transaction(async (tx) => {
        await this.repository.lockVehicle(tx, org, vehicle, revision);
        await this.repository.insert(tx, org, vehicle, actor, photo, alt, variants);
        await this.repository.audit(tx, org, vehicle, actor, "Foto adicionada.");
        readyToCommit = true;
      });
    } catch (error) {
      // A failed commit response can still mean PostgreSQL committed the transaction.
      if (!readyToCommit) {
        const cleanup = await Promise.allSettled(written.map((key) => this.storage.delete(key)));
        if (cleanup.some((result) => result.status === "rejected")) {
          this.logger.warn("Falha ao limpar mídia temporária. Execute a reconciliação.");
        }
      } else {
        this.logger.warn("Resultado da gravação de mídia indeterminado. Execute a reconciliação.");
      }
      throw error;
    }
    return this.repository.list(org, vehicle);
  }
}
