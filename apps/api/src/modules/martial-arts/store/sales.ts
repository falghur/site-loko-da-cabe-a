import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import { DatabaseService } from '../../../core/database/database.service.js';

type SaleItem = {
  id: string;
  quantity: number;
  name: string;
  sku: string;
  attributes: Record<string, string>;
  unit: string;
  cost: string | null;
  discount?: string;
};

@Injectable()
export class StoreSales {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async summary(org: string) {
    const { rows: [summary] } = await this.database.connections.martialArts.db.execute(sql`
      WITH sales AS (
        SELECT s.net_cents, (s.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day,
          s.charge_id, c.cancelled_at, CASE WHEN s.charge_id IS NULL THEN s.net_cents
            ELSE coalesce(payments.received, 0) END AS received
        FROM platform.store_sales s
        LEFT JOIN platform.charges c ON c.organization_id = s.organization_id AND c.id = s.charge_id
        CROSS JOIN LATERAL (
          SELECT sum(p.amount_cents) AS received FROM platform.payments p
          WHERE p.organization_id = s.organization_id AND p.charge_id = s.charge_id AND p.reversed_at IS NULL
        ) payments
        WHERE s.organization_id = ${org} AND NOT EXISTS (
          SELECT 1 FROM platform.store_sale_reversals r WHERE r.organization_id = s.organization_id AND r.sale_id = s.id
        )
      ), calendar AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today)
      SELECT coalesce(sum(net_cents) FILTER (WHERE day = today AND cancelled_at IS NULL), 0)::text AS "todayCents",
        coalesce(sum(net_cents) FILTER (WHERE day BETWEEN date_trunc('month', today)::date AND today
          AND cancelled_at IS NULL), 0)::text AS "monthCents",
        coalesce(sum(received), 0)::text AS "receivedCents",
        coalesce(sum(greatest(net_cents - received, 0)) FILTER
          (WHERE charge_id IS NOT NULL AND cancelled_at IS NULL), 0)::text AS "outstandingCents"
      FROM sales CROSS JOIN calendar
    `);
    return summary;
  }

  async margin(org: string, from: string, to: string) {
    const { rows: [report] } = await this.database.connections.martialArts.db.execute(sql`
      WITH totals AS (
        SELECT coalesce(sum(i.unit_cents::numeric * i.quantity), 0) AS gross,
          coalesce(sum(i.discount_cents), 0) AS discount,
          coalesce(sum(i.unit_cost_cents::numeric * i.quantity), 0) AS cost,
          count(*) FILTER (WHERE i.unit_cost_cents IS NULL) AS missing
        FROM platform.store_sales s
        JOIN platform.store_sale_items i ON i.organization_id = s.organization_id AND i.sale_id = s.id
        LEFT JOIN platform.charges c ON c.organization_id = s.organization_id AND c.id = s.charge_id
        WHERE s.organization_id = ${org} AND NOT EXISTS (
          SELECT 1 FROM platform.store_sale_reversals r WHERE r.organization_id = s.organization_id AND r.sale_id = s.id
        ) AND c.cancelled_at IS NULL
          AND s.created_at >= (${from}::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
          AND s.created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
      )
      SELECT gross::text AS "grossCents", discount::text AS "discountCents",
        (gross - discount)::text AS "netCents", missing::text AS "itemsWithoutCost",
        CASE WHEN missing = 0 THEN cost::text END AS "costCents",
        CASE WHEN missing = 0 THEN (gross - discount - cost)::text END AS "profitCents"
      FROM totals
    `);
    return report;
  }

  async bestSellers(org: string, from: string, to: string, category?: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT p.id, p.name, sum(i.quantity)::text AS quantity
      FROM platform.store_sales s
      JOIN platform.store_sale_items i ON i.organization_id = s.organization_id AND i.sale_id = s.id
      JOIN platform.store_sellables v ON v.organization_id = i.organization_id AND v.id = i.sellable_id
      JOIN platform.store_products p ON p.organization_id = v.organization_id AND p.id = v.product_id
      LEFT JOIN platform.charges c ON c.organization_id = s.organization_id AND c.id = s.charge_id
      WHERE s.organization_id = ${org} AND NOT EXISTS (
          SELECT 1 FROM platform.store_sale_reversals r WHERE r.organization_id = s.organization_id AND r.sale_id = s.id
        ) AND c.cancelled_at IS NULL
        AND s.created_at >= (${from}::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
        AND s.created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
        AND (${category ?? null}::uuid IS NULL OR p.category_id = ${category ?? null}::uuid)
      GROUP BY p.id, p.name ORDER BY sum(i.quantity) DESC, p.name, p.id LIMIT 10
    `);
    return rows;
  }

  async reverse(org: string, id: string, actor: string, reason: string) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const { rows: [sale] } = await tx.execute<{ chargeId: string | null }>(sql`
        SELECT charge_id AS "chargeId" FROM platform.store_sales
        WHERE organization_id = ${org} AND id = ${id}
      `);
      if (!sale) throw new NotFoundException('Venda não encontrada.');
      await tx.execute(sql`UPDATE platform.store_orders SET status='cancelled',revision=revision+1
        WHERE organization_id=${org} AND status='ready' AND reservation_expires_at IS NULL
        AND id=(SELECT order_id FROM platform.store_sales WHERE organization_id=${org} AND id=${id})`);
      const { rows: [reversal] } = await tx.execute(sql`
        INSERT INTO platform.store_sale_reversals (organization_id, sale_id, actor_id, reason)
        VALUES (${org}, ${id}, ${actor}, ${reason})
        ON CONFLICT DO NOTHING RETURNING created_at AS "reversedAt"
      `);
      if (!reversal) throw new ConflictException('Venda já estornada.');
      if (sale.chargeId) {
        await tx.execute(sql`
          UPDATE platform.charges SET cancelled_at = coalesce(cancelled_at, now()),
            cancellation_reason = coalesce(cancellation_reason, ${reason}), revision = revision + 1
          WHERE organization_id = ${org} AND id = ${sale.chargeId}
        `);
        await tx.execute(sql`
          WITH reversed AS (
            UPDATE platform.payments SET reversed_at = now(), reversed_by = ${actor}, reversal_reason = ${reason}
            WHERE organization_id = ${org} AND charge_id = ${sale.chargeId} AND reversed_at IS NULL
            RETURNING id
          )
          INSERT INTO platform.finance_events (organization_id, actor_id, resource_type, resource_id, event_type)
          SELECT ${org}::uuid, ${actor}::uuid, 'payment', id, 'store_payment_reversed' FROM reversed
          UNION ALL SELECT ${org}::uuid, ${actor}::uuid, 'charge', ${sale.chargeId}::uuid, 'store_purchase_reversed'
        `);
      }
      const { rows: items } = await tx.execute<{ id: string; quantity: number }>(sql`
        SELECT sellable_id AS id, quantity FROM platform.store_sale_items
        WHERE organization_id = ${org} AND sale_id = ${id} ORDER BY sellable_id
      `);
      for (const item of items) {
        await tx.execute(sql`
          UPDATE platform.store_sellables SET physical = physical + ${item.quantity}, revision = revision + 1
          WHERE organization_id = ${org} AND id = ${item.id}
        `);
        await tx.execute(sql`
          INSERT INTO platform.store_inventory_movements
            (organization_id, sellable_id, physical_delta, kind, actor_id, reason, transaction_id)
          VALUES (${org}, ${item.id}, ${item.quantity}, 'return', ${actor}, ${reason}, ${id})
        `);
      }
      return reversal;
    });
  }

  async list(org: string, page: number, studentId?:string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT id, order_id AS "orderId", student_id AS "studentId", charge_id AS "chargeId",
        net_cents AS "netCents", created_at AS "createdAt"
      FROM platform.store_sales WHERE organization_id = ${org} AND (${studentId??null}::uuid IS NULL OR student_id=${studentId??null})
      ORDER BY created_at DESC, id LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  }

  async detail(org: string, id: string) {
    const { rows: [sale] } = await this.database.connections.martialArts.db.execute(sql`
      SELECT s.id, s.order_id AS "orderId", s.student_id AS "studentId", s.charge_id AS "chargeId",
        s.guardian_id AS "guardianId", s.net_cents AS "netCents", s.created_at AS "createdAt", s.point_of_sale_method AS "paymentMethod",
        (SELECT r.created_at FROM platform.store_sale_reversals r
          WHERE r.organization_id = s.organization_id AND r.sale_id = s.id) AS "reversedAt",
        coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', i.sellable_id, 'name', i.name, 'sku', i.sku, 'attributes', i.attributes,
            'quantity', i.quantity, 'unitCents', i.unit_cents::text, 'discountCents', i.discount_cents::text
          ) ORDER BY i.name, i.sellable_id)
          FROM platform.store_sale_items i WHERE i.organization_id = s.organization_id AND i.sale_id = s.id
        ), '[]'::jsonb) AS items
      FROM platform.store_sales s WHERE s.organization_id = ${org} AND s.id = ${id}
    `);
    if (!sale) throw new NotFoundException('Venda não encontrada.');
    return sale;
  }

  async pickup(org:string,orderId:string,actor:string,revision:number){
    return this.database.connections.martialArts.db.transaction(async tx=>{
      const {rows:[row]}=await tx.execute(sql`SELECT o.status,o.revision FROM platform.store_orders o
       JOIN platform.store_sales s ON s.organization_id=o.organization_id AND s.order_id=o.id
       WHERE o.organization_id=${org} AND o.id=${orderId} AND o.reservation_expires_at IS NULL FOR UPDATE OF o`);
      if(row?.status==='completed')return {completed:true};
      if(row?.status!=='ready'||row.revision!==revision)throw new ConflictException("Pedido alterado ou indisponível.");
      await tx.execute(sql`INSERT INTO platform.store_order_pickups(organization_id,order_id,actor_id)
        VALUES (${org},${orderId},${actor})`);
      await tx.execute(sql`UPDATE platform.store_orders SET status='completed',revision=revision+1
       WHERE organization_id=${org} AND id=${orderId}`);
      return {completed:true};
    });
  }

  async convertPaidOrder(org: string, orderId: string, actor: string, revision: number, paymentMethod: string,awaitPickup=false) {
    const db = this.database.connections.martialArts.db;
    return db.transaction(async tx => {
      const { rows: [order] } = await tx.execute<{ revision: number; status: string; valid: boolean; supported:boolean }>(sql`
        SELECT revision, status, coalesce(reservation_expires_at > now(), false) AS valid,
          to_regclass('platform.store_order_pickups') IS NOT NULL AS supported
        FROM platform.store_orders WHERE organization_id = ${org} AND id = ${orderId} FOR UPDATE
      `);
      if (order && awaitPickup && !order.supported) throw new ConflictException('A retirada em duas etapas requer a atualização do sistema.');
      if (order?.status === 'completed'||order?.status==='ready') {
        const { rows: [existing] } = await tx.execute(sql`
          SELECT id, net_cents AS "netCents" FROM platform.store_sales WHERE organization_id = ${org} AND order_id = ${orderId}
        `);
        if (existing) return existing;
      }
      if (!order?.valid || order.revision !== revision || !['confirmed', 'awaiting_payment', 'ready'].includes(order.status)) {
        throw new ConflictException('O pedido precisa de uma reserva vigente e da revisão atual.');
      }
      const { rows: items } = await tx.execute<SaleItem>(sql`
        SELECT i.sellable_id AS id, i.quantity, i.name, i.sku, i.attributes, i.unit_cents AS unit,
          coalesce(s.cost_cents, p.cost_cents) AS cost
        FROM platform.store_order_items i
        JOIN platform.store_sellables s ON s.organization_id = i.organization_id AND s.id = i.sellable_id
        JOIN platform.store_products p ON p.organization_id = s.organization_id AND p.id = s.product_id
        WHERE i.organization_id = ${org} AND i.order_id = ${orderId}
        ORDER BY s.id FOR UPDATE OF s
      `);
      const net = items.reduce((sum, item) => sum + BigInt(item.unit) * BigInt(item.quantity), 0n);
      if (!items.length || net > BigInt(Number.MAX_SAFE_INTEGER)) throw new ConflictException('Total da venda inválido.');
      const { rows: [sale] } = await tx.execute<{ id: string; netCents: string }>(sql`
        INSERT INTO platform.store_sales (organization_id, operation_key, order_id, net_cents, created_by, point_of_sale_method)
        VALUES (${org}, gen_random_uuid(), ${orderId}, ${net.toString()}, ${actor}, ${paymentMethod})
        RETURNING id, net_cents AS "netCents"
      `);
      await this.recordItems(tx, org, sale.id, actor, items, true);
      await tx.execute(sql`
        UPDATE platform.store_orders SET status = ${awaitPickup?'ready':'completed'}, reservation_expires_at = NULL, revision = revision + 1
        WHERE organization_id = ${org} AND id = ${orderId}
      `);
      return sale;
    });
  }

  async counterSale(org: string, actor: string, key: string, paymentMethod: string, requested: { id: string; quantity: number; discountCents: number }[], studentId?: string, paidCents?: number, discountReason?: string, guardianId?: string) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org + ':' + key}, 130320))`);
      const { rows: [existing] } = await tx.execute(sql`
        SELECT id, net_cents AS "netCents", charge_id AS "chargeId" FROM platform.store_sales
        WHERE organization_id = ${org} AND operation_key = ${key}
      `);
      if (existing) return existing;
      const values = requested.map(item => sql`(${item.id}::uuid, ${item.quantity}::integer, ${item.discountCents}::bigint)`);
      const { rows: items } = await tx.execute<SaleItem>(sql`
        SELECT s.id, r.quantity, r.discount::text AS discount, p.name, s.sku, s.attributes,
          coalesce(s.price_cents, p.price_cents) AS unit, coalesce(s.cost_cents, p.cost_cents) AS cost
        FROM (VALUES ${sql.join(values, sql`, `)}) r(id, quantity, discount)
        JOIN platform.store_sellables s ON s.id = r.id AND s.organization_id = ${org} AND s.active
        JOIN platform.store_products p ON p.organization_id = s.organization_id AND p.id = s.product_id AND p.active
        WHERE s.physical - s.reserved >= r.quantity
        ORDER BY s.id FOR UPDATE OF s
      `);
      if (items.length !== requested.length) throw new ConflictException('Um ou mais itens não têm estoque disponível.');
      let net = 0n;
      for (const item of items) {
        const subtotal = BigInt(item.unit) * BigInt(item.quantity);
        const discount = BigInt(item.discount ?? 0);
        if (discount > subtotal) throw new ConflictException('O desconto excede o valor do item.');
        net += subtotal - discount;
      }
      if (net > BigInt(Number.MAX_SAFE_INTEGER)) throw new ConflictException('Total da venda inválido.');
      const paid = paidCents === undefined ? net : BigInt(paidCents);
      if (paid > net || (!studentId && paid !== net)) throw new ConflictException('Valor recebido inválido para esta venda.');
      if (guardianId) {
        const { rows: [guardian] } = await tx.execute(sql`
          SELECT guardian_id FROM platform.student_guardians
          WHERE organization_id = ${org} AND student_id = ${studentId ?? null} AND guardian_id = ${guardianId}
          FOR SHARE
        `);
        if (!guardian) throw new ConflictException('O responsável precisa estar vinculado ao aluno.');
      }
      let chargeId: string | null = null;
      if (studentId) {
        const { rows: [student] } = await tx.execute(sql`
          SELECT id FROM platform.students WHERE organization_id = ${org} AND id = ${studentId} FOR SHARE
        `);
        if (!student) throw new ConflictException('Aluno indisponível.');
        const { rows: [charge] } = await tx.execute<{ id: string }>(sql`
          INSERT INTO platform.charges (organization_id, student_id, kind, description, original_cents, due_date, created_by)
          VALUES (${org}, ${studentId}, 'store', 'Compra na loja', ${net.toString()},
            (now() AT TIME ZONE 'America/Sao_Paulo')::date, ${actor})
          RETURNING id
        `);
        chargeId = charge.id;
        await tx.execute(sql`
          INSERT INTO platform.finance_events (organization_id, actor_id, resource_type, resource_id, event_type)
          VALUES (${org}, ${actor}, 'charge', ${chargeId}, 'store_purchase')
        `);
        if (paid > 0n) {
          const { rows: [payment] } = await tx.execute<{ id: string }>(sql`
            INSERT INTO platform.payments (organization_id, charge_id, amount_cents, payment_date, method, created_by)
            VALUES (${org}, ${chargeId}, ${paid.toString()}, (now() AT TIME ZONE 'America/Sao_Paulo')::date,
              ${paymentMethod}, ${actor})
            RETURNING id
          `);
          await tx.execute(sql`
            INSERT INTO platform.finance_events (organization_id, actor_id, resource_type, resource_id, event_type)
            VALUES (${org}, ${actor}, 'payment', ${payment.id}, 'store_payment')
          `);
        }
      }
      const { rows: [sale] } = await tx.execute<{ id: string; netCents: string }>(sql`
        INSERT INTO platform.store_sales (organization_id, operation_key, net_cents, created_by, point_of_sale_method, student_id, charge_id, discount_reason, guardian_id)
        VALUES (${org}, ${key}, ${net.toString()}, ${actor}, ${chargeId ? null : paymentMethod}, ${studentId ?? null}, ${chargeId}, ${discountReason ?? null}, ${guardianId ?? null})
        RETURNING id, net_cents AS "netCents", charge_id AS "chargeId"
      `);
      await this.recordItems(tx, org, sale.id, actor, items, false);
      return sale;
    });
  }

  private async recordItems(
    tx: Pick<DatabaseService['connections']['martialArts']['db'], 'execute'>,
    org: string,
    saleId: string,
    actor: string,
    items: SaleItem[],
    reserved: boolean,
  ) {
      for (const item of items) {
        const { rows } = await tx.execute(sql`
          UPDATE platform.store_sellables
          SET physical = physical - ${item.quantity}, reserved = reserved - ${reserved ? item.quantity : 0}, revision = revision + 1
          WHERE organization_id = ${org} AND id = ${item.id} AND CASE WHEN ${reserved} THEN reserved ELSE physical - reserved END >= ${item.quantity}
          RETURNING id
        `);
        if (!rows.length) throw new ConflictException('Estoque insuficiente para concluir a venda.');
        await tx.execute(sql`
          INSERT INTO platform.store_sale_items
            (organization_id, sale_id, sellable_id, name, sku, attributes, quantity, unit_cents, unit_cost_cents, discount_cents)
          VALUES (${org}, ${saleId}, ${item.id}, ${item.name}, ${item.sku}, ${JSON.stringify(item.attributes)}::jsonb,
            ${item.quantity}, ${item.unit}, ${item.cost}, ${item.discount ?? 0})
        `);
        await tx.execute(sql`
          INSERT INTO platform.store_inventory_movements
            (organization_id, sellable_id, physical_delta, reserved_delta, kind, actor_id, reason, transaction_id)
          VALUES (${org}, ${item.id}, ${-item.quantity}, ${reserved ? -item.quantity : 0}, 'sale', ${actor}, ${reserved ? 'Retirada de pedido' : 'Venda presencial'}, ${saleId})
        `);
      }
  }
}
