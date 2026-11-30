import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';

export const inventoryAdjustment = z.strictObject({
  kind: z.enum(['entry', 'adjustment']),
  quantity: z.number().int().min(-1000000).max(1000000).refine(value => value !== 0),
  reason: z.string().trim().min(1).max(500),
  revision: z.number().int().positive(),
}).refine(value => value.kind !== 'entry' || value.quantity > 0, {
  path: ['quantity'],
  message: 'A entrada precisa ter quantidade positiva.',
});

@Injectable()
export class StoreInventory {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async summary(organizationId: string) {
    const { rows: [summary] } = await this.database.connections.martialArts.db.execute(sql`
      SELECT count(*) FILTER (WHERE s.physical = s.reserved)::int AS "outOfStock",
        count(*) FILTER (WHERE s.physical - s.reserved BETWEEN 1 AND s.minimum)::int AS "lowStock",
        coalesce((
          SELECT jsonb_agg(to_jsonb(recent) ORDER BY recent."createdAt" DESC, recent.id)
          FROM (
            SELECT m.id, p.name, s.sku, m.kind, m.physical_delta AS "physicalDelta",
              m.reserved_delta AS "reservedDelta", m.created_at AS "createdAt"
            FROM platform.store_inventory_movements m
            JOIN platform.store_sellables s ON s.organization_id = m.organization_id AND s.id = m.sellable_id
            JOIN platform.store_products p ON p.organization_id = s.organization_id AND p.id = s.product_id
            WHERE m.organization_id = ${organizationId}
            ORDER BY m.created_at DESC, m.id LIMIT 10
          ) recent
        ), '[]'::jsonb) AS movements
      FROM platform.store_sellables s
      JOIN platform.store_products p ON p.organization_id = s.organization_id AND p.id = s.product_id
      WHERE s.organization_id = ${organizationId} AND s.active AND p.active
    `);
    return summary;
  }

  async list(organizationId: string, search: string, page: number) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT s.id, s.sku, s.attributes, p.name, p.id AS "productId",
        coalesce(s.price_cents, p.price_cents) AS "priceCents",
        s.physical, s.reserved, s.physical - s.reserved AS available, s.minimum,
        s.active AND p.active AS active, s.revision,
        CASE WHEN s.physical = s.reserved THEN 'out'
          WHEN s.physical - s.reserved <= s.minimum THEN 'low' ELSE 'available' END AS status
      FROM platform.store_sellables s
      JOIN platform.store_products p ON p.organization_id = s.organization_id AND p.id = s.product_id
      WHERE s.organization_id = ${organizationId}
        AND (strpos(lower(s.sku), lower(${search})) > 0 OR strpos(lower(p.name), lower(${search})) > 0)
      ORDER BY p.name, s.sku, s.id LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  }

  async history(organizationId: string, sellableId: string, page: number) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT id, physical_delta AS "physicalDelta", reserved_delta AS "reservedDelta",
        kind, actor_id AS "actorId", reason, transaction_id AS "transactionId", created_at AS "createdAt"
      FROM platform.store_inventory_movements
      WHERE organization_id = ${organizationId} AND sellable_id = ${sellableId}
      ORDER BY created_at DESC, id LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  }

  async adjust(
    organizationId: string,
    sellableId: string,
    actorId: string,
    input: z.infer<typeof inventoryAdjustment>,
  ) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const { rows: [stock] } = await tx.execute<{
        physical: number;
        reserved: number;
        available: number;
        minimum: number;
        revision: number;
      }>(sql`
        UPDATE platform.store_sellables
        SET physical = physical + ${input.quantity}, revision = revision + 1
        WHERE organization_id = ${organizationId} AND id = ${sellableId}
          AND revision = ${input.revision}
          AND physical::bigint + ${input.quantity} BETWEEN reserved AND 2147483647
        RETURNING physical, reserved, physical - reserved AS available, minimum, revision
      `);
      if (!stock) {
        throw new ConflictException('Estoque indisponível, alterado ou insuficiente para este ajuste.');
      }
      await tx.execute(sql`
        INSERT INTO platform.store_inventory_movements
          (organization_id, sellable_id, physical_delta, kind, actor_id, reason)
        VALUES (${organizationId}, ${sellableId}, ${input.quantity}, ${input.kind}, ${actorId}, ${input.reason})
      `);
      return stock;
    });
  }
}
