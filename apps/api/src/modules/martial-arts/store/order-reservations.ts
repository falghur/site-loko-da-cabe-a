import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import { DatabaseService } from '../../../core/database/database.service.js';

@Injectable()
export class OrderReservations {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async summary(organizationId: string) {
    const { rows: [summary] } = await this.database.connections.martialArts.db.execute(sql`
      SELECT count(*) FILTER (WHERE status IN ('new', 'in_progress') AND NOT availability_inquiry)::int AS pending,
        count(*) FILTER (WHERE status IN ('new', 'in_progress') AND availability_inquiry)::int AS "availabilityInquiries",
        count(*) FILTER (WHERE status = 'ready' AND (reservation_expires_at IS NULL OR reservation_expires_at > now()))::int AS ready,
        count(*) FILTER (WHERE reservation_expires_at <= now())::int AS expired
      FROM platform.store_orders WHERE organization_id = ${organizationId}
    `);
    return summary;
  }

  async list(organizationId: string, page: number, search: string, status?: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT id, availability_inquiry AS "availabilityInquiry", customer_name AS "customerName", phone, status, revision, created_at AS "createdAt",
        reservation_expires_at AS "reservationExpiresAt"
      FROM platform.store_orders
      WHERE organization_id = ${organizationId} AND (${status ?? null}::text IS NULL OR status = ${status ?? null})
        AND (strpos(lower(customer_name), lower(${search})) > 0 OR strpos(phone, ${search}) > 0
          OR strpos(id::text, lower(${search})) > 0)
      ORDER BY created_at DESC, id LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  }

  async detail(organizationId: string, orderId: string) {
    const { rows: [order] } = await this.database.connections.martialArts.db.execute(sql`
      SELECT o.id, o.availability_inquiry AS "availabilityInquiry", o.customer_name AS "customerName", o.phone, o.email, o.message, o.notes,
        EXISTS(SELECT 1 FROM platform.store_sales s WHERE s.organization_id=o.organization_id AND s.order_id=o.id) AS "linkedSale",
        to_regclass('platform.store_order_pickups') IS NOT NULL AS "pickupSupported",
        o.status, o.revision, o.created_at AS "createdAt", o.reservation_expires_at AS "reservationExpiresAt",
        coalesce((
          SELECT jsonb_agg(jsonb_build_object('id', i.sellable_id, 'name', i.name, 'sku', i.sku,
            'attributes', i.attributes, 'quantity', i.quantity, 'unitCents', i.unit_cents::text) ORDER BY i.name, i.sellable_id)
          FROM platform.store_order_items i WHERE i.organization_id = o.organization_id AND i.order_id = o.id
        ), '[]'::jsonb) AS items
      FROM platform.store_orders o WHERE o.organization_id = ${organizationId} AND o.id = ${orderId}
    `);
    if (!order) throw new NotFoundException('Pedido não encontrado.');
    return order;
  }

  async update(organizationId: string, orderId: string, revision: number, notes: string, status?: string) {
    const { rows: [order] } = await this.database.connections.martialArts.db.execute(sql`
      UPDATE platform.store_orders SET notes = ${notes}, status = coalesce(${status ?? null}::text, status),
        revision = revision + 1
      WHERE organization_id = ${organizationId} AND id = ${orderId} AND revision = ${revision}
        AND (${status ?? null}::text IS NULL
          OR (${status ?? null} = 'in_progress' AND status IN ('new', 'in_progress'))
          OR ((${status ?? null}='awaiting_payment' OR (${status ?? null}='ready' AND status='ready')) AND status IN ('confirmed', 'awaiting_payment', 'ready')
            AND reservation_expires_at > now()))
      RETURNING id, status, revision, notes
    `);
    if (!order) throw new ConflictException('Pedido alterado ou mudança de status indisponível.');
    return order;
  }

  async transition(organizationId: string, orderId: string, actorId: string, revision: number, action: 'confirm' | 'cancel' | 'expire') {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const { rows: [order] } = await tx.execute<{ status: string; reserved: boolean; expired: boolean }>(sql`
        SELECT status, reservation_expires_at IS NOT NULL AS reserved,
          coalesce(reservation_expires_at <= now(), false) AS expired
        FROM platform.store_orders
        WHERE organization_id = ${organizationId} AND id = ${orderId} AND revision = ${revision}
        FOR UPDATE
      `);
      if (!order || ['completed', 'cancelled'].includes(order.status) || (order.status==='ready'&&!order.reserved)
        || (action === 'expire' && !order.expired)
        || (action === 'confirm' && !['new', 'in_progress'].includes(order.status))) {
        throw new ConflictException('Pedido indisponível, já processado ou alterado.');
      }
      if (action === 'confirm' || order.reserved) {
        const { rows: items } = await tx.execute<{ id: string; quantity: number }>(sql`
          SELECT sellable_id AS id, quantity FROM platform.store_order_items
          WHERE organization_id = ${organizationId} AND order_id = ${orderId} ORDER BY sellable_id
        `);
        if (!items.length) throw new ConflictException('O pedido não contém itens.');
        for (const item of items) {
          const delta = action === 'confirm' ? item.quantity : -item.quantity;
          const { rows } = await tx.execute(sql`
            UPDATE platform.store_sellables
            SET reserved = reserved + ${delta}, revision = revision + 1
            WHERE organization_id = ${organizationId} AND id = ${item.id}
              AND reserved::bigint + ${delta} BETWEEN 0 AND physical
              AND (${delta} < 0 OR active)
            RETURNING id
          `);
          if (!rows.length) throw new ConflictException('Não foi possível atualizar a reserva de um item.');
          await tx.execute(sql`
            INSERT INTO platform.store_inventory_movements
              (organization_id, sellable_id, reserved_delta, kind, actor_id, reason, transaction_id)
            VALUES (${organizationId}, ${item.id}, ${delta}, ${action === 'confirm' ? 'reservation' : 'release'},
              ${actorId}, ${action === 'confirm' ? 'Confirmação do pedido' : action === 'expire' ? 'Reserva vencida' : 'Cancelamento do pedido'}, ${orderId})
          `);
        }
      }
      const { rows: [updated] } = await tx.execute(sql`
        UPDATE platform.store_orders
        SET status = ${action === 'confirm' ? 'confirmed' : 'cancelled'}, revision = revision + 1,
          reservation_expires_at = CASE WHEN ${action} = 'confirm' THEN now() + interval '7 days' END
        WHERE organization_id = ${organizationId} AND id = ${orderId}
        RETURNING id, status, revision, reservation_expires_at AS "reservationExpiresAt"
      `);
      return updated;
    });
  }
}
