import { ConflictException, Inject, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from '@platform/database';
import { DatabaseService } from '../../../core/database/database.service.js';
import { ImageProcessing } from '../../../core/media/image-processing.js';
import { LocalStorage } from '../../../core/storage/storage.js';

@Injectable()
export class StoreMedia {
  private readonly root = process.env.MEDIA_STORAGE_ROOT ?? '/var/lib/platform/media';
  private readonly directory = join(this.root, 'martial-arts-store');
  private readonly storage = new LocalStorage(this.directory);

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ImageProcessing) private readonly processing: ImageProcessing,
  ) {}

  async upload(org: string, product: string, actor: string, alt: string, input: Buffer, sellable: string | null) {
    const id = randomUUID();
    const variants = await this.processing.process(input);
    await new LocalStorage(this.root).verifyRoot();
    await mkdir(this.directory, { mode: 0o700, recursive: true });
    await this.storage.verifyRoot();
    const written: string[] = [];
    let committing = false;
    try {
      return await this.database.connections.martialArts.db.transaction(async tx => {
        const { rows: [owner] } = await tx.execute(sql`
          SELECT id FROM platform.store_products p WHERE p.organization_id = ${org} AND p.id = ${product}
            AND (${sellable}::uuid IS NULL OR EXISTS (
              SELECT 1 FROM platform.store_sellables s WHERE s.organization_id = p.organization_id
                AND s.product_id = p.id AND s.id = ${sellable}
            )) FOR UPDATE
        `);
        if (!owner) throw new NotFoundException('Produto ou variação indisponível.');
        const { rows: [position] } = await tx.execute<{ count: number; next: number }>(sql`
          SELECT count(*)::int AS count, coalesce(max(display_order) + 1, 0)::int AS next
          FROM platform.store_media WHERE organization_id = ${org} AND product_id = ${product} AND removed_at IS NULL
        `);
        if (position.count >= 30) throw new ConflictException('Limite de fotos por produto atingido.');
        await tx.execute(sql`
          INSERT INTO platform.store_media (organization_id, id, product_id, sellable_id, alt, display_order, created_by)
          VALUES (${org}, ${id}, ${product}, ${sellable}, ${alt}, ${position.next}, ${actor})
        `);
        for (const variant of variants) {
          const key = `${id.replaceAll('-', '')}-${variant.name}.webp`;
          await this.storage.write(key, variant.data);
          written.push(key);
          await tx.execute(sql`
            INSERT INTO platform.store_media_variants (organization_id, media_id, variant, storage_key, width, height, byte_size)
            VALUES (${org}, ${id}, ${variant.name}, ${key}, ${variant.width}, ${variant.height}, ${variant.data.length})
          `);
        }
        committing = true;
        return { id, revision: 1 };
      });
    } catch (error) {
      if (!committing) await Promise.allSettled(written.map(key => this.storage.delete(key)));
      throw error;
    }
  }

  async list(org: string, product: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT m.id, m.sellable_id AS "sellableId", m.alt, m.display_order AS "displayOrder",
        m.cover, m.revision, v.width, v.height
      FROM platform.store_media m
      JOIN platform.store_media_variants v ON v.organization_id = m.organization_id AND v.media_id = m.id AND v.variant = 'medium'
      WHERE m.organization_id = ${org} AND m.product_id = ${product} AND m.removed_at IS NULL
      ORDER BY m.cover DESC, m.display_order, m.id
    `);
    return rows;
  }

  async update(org: string, product: string, id: string, input: {
    alt: string; displayOrder: number; cover: boolean; remove: boolean; revision: number;
  }) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      await tx.execute(sql`
        SELECT id FROM platform.store_products WHERE organization_id = ${org} AND id = ${product} FOR UPDATE
      `);
      const cover = input.cover && !input.remove;
      if (cover) {
        await tx.execute(sql`
          UPDATE platform.store_media SET cover = false, revision = revision + 1
          WHERE organization_id = ${org} AND product_id = ${product}
            AND id <> ${id} AND cover AND removed_at IS NULL
        `);
      }
      const { rows: [row] } = await tx.execute(sql`
        UPDATE platform.store_media SET alt = ${input.alt}, display_order = ${input.displayOrder},
          cover = ${cover}, removed_at = CASE WHEN ${input.remove} THEN now() END, revision = revision + 1
        WHERE organization_id = ${org} AND product_id = ${product} AND id = ${id}
          AND removed_at IS NULL AND revision = ${input.revision} AND (NOT ${cover} OR sellable_id IS NULL)
        RETURNING id, revision
      `);
      if (!row) throw new ConflictException('Foto indisponível, alterada ou incompatível com a capa.');
      return row;
    });
  }

  async image(org: string, id: string, variant: string, publicOnly: boolean) {
    const { rows: [file] } = await this.database.connections.martialArts.db.execute<{ key: string; length: number }>(sql`
      SELECT v.storage_key AS key, v.byte_size AS length
      FROM platform.store_media_variants v
      JOIN platform.store_media m ON m.organization_id = v.organization_id AND m.id = v.media_id
      JOIN platform.store_products p ON p.organization_id = m.organization_id AND p.id = m.product_id
      WHERE v.organization_id = ${org} AND v.media_id = ${id} AND v.variant = ${variant} AND m.removed_at IS NULL
        AND (${!publicOnly} OR (p.active AND p.published
          AND EXISTS (SELECT 1 FROM platform.store_categories c WHERE c.organization_id = p.organization_id AND c.id = p.category_id AND c.active)
          AND EXISTS (SELECT 1 FROM platform.school_settings sc WHERE sc.organization_id = p.organization_id AND sc.published)
          AND EXISTS (SELECT 1 FROM platform.store_settings st WHERE st.organization_id = p.organization_id AND st.public_enabled)
          AND (m.sellable_id IS NULL OR EXISTS (
            SELECT 1 FROM platform.store_sellables s WHERE s.organization_id = m.organization_id
              AND s.id = m.sellable_id AND s.active
          ))))
    `);
    if (!file || !await this.storage.exists(file.key) || await this.storage.size(file.key) !== file.length) {
      throw new NotFoundException('Imagem não encontrada.');
    }
    return new StreamableFile(await this.storage.read(file.key), { type: 'image/webp', length: file.length });
  }
}
