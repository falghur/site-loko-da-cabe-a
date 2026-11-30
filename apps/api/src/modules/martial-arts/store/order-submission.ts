import { ConflictException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import { uuid } from '../content/contracts.js';

export const orderSubmission = z.strictObject({
  organizationId: uuid,
  submissionKey: z.uuidv4().transform(value => value.toLowerCase()),
  name: z.string().trim().min(1).max(160),
  phone: z.string().max(32).transform(value => value.replace(/[ ()+.-]/g, '')).pipe(z.string().regex(/^\d{10,13}$/)),
  email: z.email().max(254).optional(),
  message: z.string().trim().max(1000).optional(),
  availabilityInquiry: z.boolean().optional(),
  honeypot: z.string().max(256).default(''),
  items: z.array(z.strictObject({ id: uuid, quantity: z.number().int().min(1).max(10000) })).min(1).max(50),
}).refine(input => !input.availabilityInquiry || input.items.length === 1, { path: ['items'] })
.refine(input => new Set(input.items.map(item => item.id.toLowerCase())).size === input.items.length, {
  path: ['items'],
  message: 'Não envie itens repetidos.',
});

@Injectable()
export class OrderSubmission {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async submit(input: z.infer<typeof orderSubmission>) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const org = input.organizationId;
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtextextended(${org + ':' + input.phone}, 130319))
      `);
      const { rows: [existing] } = await tx.execute<{ id: string }>(sql`
        SELECT id FROM platform.store_orders WHERE organization_id = ${org} AND submission_key = ${input.submissionKey}
      `);
      if (existing) return { reference: existing.id };
      const { rows: [settings] } = await tx.execute(sql`
        SELECT 1 FROM platform.store_settings st
        JOIN platform.school_settings sc ON sc.organization_id = st.organization_id
        WHERE st.organization_id = ${org} AND st.public_enabled AND sc.published
        FOR SHARE OF st, sc
      `);
      if (!settings) throw new ConflictException('Loja indisponível.');
      const { rows: [order] } = await tx.execute<{ id: string }>(sql`
        INSERT INTO platform.store_orders (organization_id, submission_key, customer_name, phone, email, message, availability_inquiry)
        VALUES (${org}, ${input.submissionKey}, ${input.name}, ${input.phone}, ${input.email ?? null}, ${input.message ?? null}, ${input.availabilityInquiry ?? false})
        ON CONFLICT (organization_id, submission_key) DO NOTHING RETURNING id
      `);
      if (!order) {
        const { rows: [previous] } = await tx.execute<{ id: string }>(sql`
          SELECT id FROM platform.store_orders WHERE organization_id = ${org} AND submission_key = ${input.submissionKey}
        `);
        if (!previous) throw new ConflictException('Pedido indisponível.');
        return { reference: previous.id };
      }
      const { rows: [window] } = await tx.execute<{ count: number }>(sql`
        SELECT count(*)::integer AS count FROM platform.store_orders
        WHERE organization_id = ${org} AND phone = ${input.phone}
          AND created_at >= now() - interval '1 hour'
      `);
      if (window.count > 5) {
        throw new HttpException('Muitas solicitações. Tente novamente mais tarde.', HttpStatus.TOO_MANY_REQUESTS);
      }
      const values = input.items.map(item => sql`(${item.id}::uuid, ${item.quantity}::integer)`);
      const { rows } = await tx.execute(sql`
        INSERT INTO platform.store_order_items (organization_id, order_id, sellable_id, name, sku, attributes, quantity, unit_cents)
        SELECT ${org}, ${order.id}, s.id, p.name, s.sku, s.attributes, requested.quantity, coalesce(s.price_cents, p.price_cents)
        FROM (VALUES ${sql.join(values, sql`, `)}) requested(id, quantity)
        JOIN platform.store_sellables s ON s.organization_id = ${org} AND s.id = requested.id AND s.active
        JOIN platform.store_products p ON p.organization_id = s.organization_id AND p.id = s.product_id
          AND p.active AND p.published AND p.public_orderable
        JOIN platform.store_categories c ON c.organization_id = p.organization_id AND c.id = p.category_id AND c.active
        WHERE CASE WHEN ${input.availabilityInquiry ?? false}
          THEN s.physical = s.reserved
          ELSE s.physical - s.reserved >= requested.quantity END
        RETURNING sellable_id
      `);
      if (rows.length !== input.items.length) throw new ConflictException(input.availabilityInquiry
        ? 'A situação deste item mudou. Atualize a página e confira a disponibilidade.'
        : 'Um ou mais itens estão indisponíveis. Confira o carrinho.');
      return { reference: order.id };
    });
  }
}
