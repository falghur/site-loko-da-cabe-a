import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { ImageVariant } from "../../../core/media/image-processing.js";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";

type Database = DatabaseService["connections"]["automotive"]["db"];
export type MediaTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

@Injectable()
export class VehicleMediaRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  private get db() {
    return this.database.connections.automotive.db;
  }

  async list(organizationId: string, vehicleId: string) {
    const { rows: [gallery] } = await this.db.execute<{ revision: number; items: unknown[] }>(sql`
      SELECT v.revision, coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'order', p.display_order, 'alt', c.alt, 'createdAt', p.created_at,
          'updatedAt', p.updated_at, 'cover', coalesce(p.id=v.cover_id, false)
        ) ORDER BY p.display_order)
        FROM platform.vehicle_photographs p
        JOIN platform.vehicle_verified_covers c
          ON c.organization_id=p.organization_id AND c.vehicle_id=p.vehicle_id AND c.id=p.id
        WHERE p.organization_id=v.organization_id AND p.vehicle_id=v.id
      ), '[]'::jsonb) AS items
      FROM platform.vehicles v WHERE v.organization_id=${organizationId} AND v.id=${vehicleId}
    `);
    if (!gallery) throw new NotFoundException("Veículo não encontrado.");
    return gallery;
  }

  async variant(org: string, vehicle: string, photo: string, variant: string, isPublic: boolean) {
    const { rows: [row] } = await this.db.execute<{ storage_key: string; byte_size: number }>(sql`
      SELECT m.storage_key, m.byte_size FROM platform.vehicle_photo_variants m
      JOIN platform.vehicles v ON v.organization_id = m.organization_id AND v.id = m.vehicle_id
      WHERE m.organization_id = ${org} AND m.vehicle_id = ${vehicle}
        AND m.photograph_id = ${photo} AND m.variant = ${variant}
        ${isPublic ? sql`AND v.publication_status = 'published' AND v.archived_at IS NULL` : sql``}
    `);
    if (!row) throw new NotFoundException("Foto não encontrada.");
    return row;
  }

  async lockVehicle(tx: MediaTransaction, organizationId: string, vehicleId: string, revision: number) {
    const { rows: [vehicle] } = await tx.execute<{
      revision: number; cover_id: string | null; archived_at: Date | null; publication_status: string;
    }>(sql`
      SELECT revision, cover_id, archived_at, publication_status FROM platform.vehicles
      WHERE organization_id = ${organizationId} AND id = ${vehicleId} FOR UPDATE
    `);
    if (!vehicle) throw new NotFoundException("Veículo não encontrado.");
    if (vehicle.revision !== revision) throw new ConflictException("Versão desatualizada.");
    if (vehicle.archived_at) throw new ConflictException("Veículo arquivado.");
    return vehicle;
  }

  async insert(
    tx: MediaTransaction, organizationId: string, vehicleId: string, actor: string, photoId: string,
    alt: string, variants: readonly (ImageVariant & { key: string })[],
  ) {
    const { rows: [gallery] } = await tx.execute<{ count: number; next_order: number }>(sql`
      SELECT count(*)::int AS count, coalesce(max(display_order) + 1, 0)::int AS next_order
      FROM platform.vehicle_photographs
      WHERE organization_id = ${organizationId} AND vehicle_id = ${vehicleId}
    `);
    if (gallery.count >= 20) throw new ConflictException("Limite de 20 fotos por veículo atingido.");
    const main = variants.find((variant) => variant.name === "main");
    if (!main || variants.length !== 3) throw new Error("Variantes de imagem incompletas.");
    const source = `/public/automotive/vehicles/${vehicleId}/photos/${photoId}/main?organization=${organizationId}`;
    await tx.execute(sql`
      INSERT INTO platform.vehicle_verified_covers (organization_id, vehicle_id, id, src, alt, width, height)
      VALUES (${organizationId}, ${vehicleId}, ${photoId}, ${source}, ${alt}, ${main.width}, ${main.height})
    `);
    await tx.execute(sql`
      INSERT INTO platform.vehicle_photographs (organization_id, vehicle_id, id, display_order, uploaded_by)
      VALUES (${organizationId}, ${vehicleId}, ${photoId}, ${gallery.next_order}, ${actor})
    `);
    for (const variant of variants) {
      await tx.execute(sql`
        INSERT INTO platform.vehicle_photo_variants (
          organization_id, vehicle_id, photograph_id, variant, storage_key, width, height, byte_size
        )
        VALUES (${organizationId}, ${vehicleId}, ${photoId}, ${variant.name}, ${variant.key},
                ${variant.width}, ${variant.height}, ${variant.data.length})
      `);
    }
    await tx.execute(sql`
      UPDATE platform.vehicles SET cover_id = coalesce(cover_id, ${photoId}), revision = revision + 1, updated_at = now()
      WHERE organization_id = ${organizationId} AND id = ${vehicleId}
    `);
  }

  async photos(tx: MediaTransaction, org: string, vehicle: string) {
    const { rows } = await tx.execute<{ id: string }>(sql`
      SELECT id FROM platform.vehicle_photographs WHERE organization_id=${org} AND vehicle_id=${vehicle}
    `);
    return rows.map(({ id }) => id);
  }

  async objects(tx: MediaTransaction, org: string, vehicle: string, photo: string) {
    const { rows } = await tx.execute<{ storage_key: string; byte_size: number }>(sql`
      SELECT storage_key, byte_size FROM platform.vehicle_photo_variants
      WHERE organization_id=${org} AND vehicle_id=${vehicle} AND photograph_id=${photo}
    `);
    return rows;
  }

  async reorder(tx: MediaTransaction, org: string, vehicle: string, ids: string[]) {
    for (const [index, id] of ids.entries()) {
      await tx.execute(sql`
        UPDATE platform.vehicle_photographs SET display_order=${index}, updated_at=now()
        WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${id}
      `);
    }
  }

  async editAlt(tx: MediaTransaction, org: string, vehicle: string, photo: string, alt: string) {
    await tx.execute(sql`
      UPDATE platform.vehicle_verified_covers SET alt=${alt}
      WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${photo}
    `);
    await tx.execute(sql`
      UPDATE platform.vehicle_photographs SET updated_at=now()
      WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${photo}
    `);
  }

  async remove(tx: MediaTransaction, org: string, vehicle: string, photo: string) {
    await tx.execute(sql`
      DELETE FROM platform.vehicle_photo_variants WHERE organization_id=${org} AND vehicle_id=${vehicle} AND photograph_id=${photo}
    `);
    await tx.execute(sql`
      DELETE FROM platform.vehicle_photographs WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${photo}
    `);
    await tx.execute(sql`
      DELETE FROM platform.vehicle_verified_covers WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${photo}
    `);
  }

  async revise(tx: MediaTransaction, org: string, vehicle: string, cover: string | null) {
    await tx.execute(sql`
      UPDATE platform.vehicles SET cover_id=${cover}, revision=revision+1, updated_at=now()
      WHERE organization_id=${org} AND id=${vehicle}
    `);
  }

  async audit(tx: MediaTransaction, org: string, vehicle: string, actor: string, reason: string) {
    await tx.execute(sql`
      INSERT INTO platform.vehicle_events (organization_id, vehicle_id, actor_id, event_type, previous_state, new_state, reason)
      SELECT organization_id, id, ${actor}, 'updated',
        jsonb_build_object('revision', revision-1, 'status', commercial_status, 'publication', publication_status, 'archived', false),
        jsonb_build_object('revision', revision, 'status', commercial_status, 'publication', publication_status, 'archived', false),
        ${reason}
      FROM platform.vehicles WHERE organization_id=${org} AND id=${vehicle}
    `);
  }

  async transaction<T>(operation: (tx: MediaTransaction) => Promise<T>) {
    return this.db.transaction(operation);
  }
}
